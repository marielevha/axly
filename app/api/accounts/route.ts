import { mcpLanguage } from '@/lib/mcp-localization';
import { translate } from '@/lib/translations';
import { pageSizeFor } from '@/lib/pagination-config';
import { paginationFor, positiveInteger } from '@/lib/pagination';
﻿import { NextResponse } from 'next/server';
import { isSameOrigin } from '@/lib/request-origin';
import { randomUUID } from 'node:crypto';
import { getAccess } from '@/lib/authz';
import { getIdentityPool as getDatabasePool } from '@/lib/db';
import { ensureInternalAuth, passwordHash } from '@/lib/auth/internal';
import { ACCOUNT_ROLES, type AccountRole } from '@/lib/account-types';
import { AccountError, mutateAccount, type AccountMutation } from '@/lib/account-management';
import { logger } from '@/lib/logger';

const response = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { 'cache-control': 'no-store' } });
async function administrator(req: Request) {
  await ensureInternalAuth();
  const me = await getAccess(req);
  if (me?.role !== 'Administrateur') throw new AccountError(translate('fr', 'server.messages.administrator.access.required'), 403, "server.messages.administrator.access.required");
  return me;
}
function failure(error: unknown, req: Request) {
  if (error instanceof AccountError) return response({ error: error.messageKey ? translate(mcpLanguage(req),error.messageKey) : error.message }, error.status);
  const dbError = error as { code?: string; errcode?: number };
  if (dbError.code === '23505' || dbError.errcode === 2067 || dbError.errcode === 1555) return response({ error: translate(mcpLanguage(req), "api.accounts.emailTaken") }, 409);
  logger.error('accounts.failure', { error });
  return response({ error: translate(mcpLanguage(req), "api.accounts.updateFailed") }, 500);
}
async function input(req: Request): Promise<Record<string, unknown>> {
  if (!isSameOrigin(req)) throw new AccountError(translate('fr', 'lib.mailhttp.origin.refused'), 403, "lib.mailhttp.origin.refused");
  if (Number(req.headers.get('content-length') ?? 0) > 8192) throw new AccountError(translate('fr', 'lib.mailhttp.request.too.large'), 413, "lib.mailhttp.request.too.large");
  try {
    const body: unknown = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body as Record<string, unknown>;
  } catch { throw new AccountError(translate('fr', 'ai.models.invalid.request'), 400, "ai.models.invalid.request"); }
}
const validRole = (value: unknown): value is AccountRole => typeof value === 'string' && (ACCOUNT_ROLES as readonly string[]).includes(value);
function checkedName(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length < 2 || value.trim().length > 80) throw new AccountError(translate('fr', 'SettingsView.name.validation'), 400, "SettingsView.name.validation");
  return value.trim();
}
async function checkedPassword(value: unknown): Promise<string> {
  if (typeof value !== 'string' || value.length < 12 || value.length > 128) throw new AccountError(translate('fr', 'security.passwordLength'), 400, "security.passwordLength");
  return passwordHash(value);
}
export async function GET(req: Request) {
  try {
    const me = await administrator(req);
    const pool = getDatabasePool();
    const params = new URL(req.url).searchParams;
    const search = (params.get('search') ?? '').trim().toLowerCase().slice(0,200);
    const role = params.get('role') ?? '', status = params.get('status') ?? '';
    const filter = `FROM internal_users u LEFT JOIN internal_user_state s ON s.user_id=u.id LEFT JOIN profiles p ON p.email=u.email
      WHERE ($1='' OR u.role=$1) AND ($2='' OR COALESCE(s.status,'active')=$2) AND ($3='' OR lower(u.name || ' ' || u.email || ' ' || COALESCE(p.team,'')) LIKE $4)`;
    const values = [role,status,search,'%'+search+'%'];
    const count = await pool.query(`SELECT count(*) AS total ${filter}`,values);
    const pagination = paginationFor(Number(count.rows[0].total),positiveInteger(params.get('page'),1),pageSizeFor('accounts'));
    const historyCount = await pool.query('SELECT count(*) AS total FROM internal_account_events');
    const historyPagination = paginationFor(Number(historyCount.rows[0].total),positiveInteger(params.get('historyPage'),1),pageSizeFor('history'));
    const [users,events,stats] = await Promise.all([
      pool.query(`SELECT u.id,u.email,u.name,u.role,u.created_at,COALESCE(s.status,'active') AS status,s.last_login_at,
        p.team,p.title,(SELECT count(*) FROM internal_sessions sessions WHERE sessions.user_id=u.id AND sessions.expires_at > $5) AS session_count,
        (SELECT count(*) FROM prompts WHERE deleted_at IS NULL AND author_email=u.email) AS prompt_count
        ${filter} ORDER BY u.created_at DESC,u.id LIMIT $6 OFFSET $7`, [...values,new Date().toISOString(),pagination.pageSize,(pagination.page-1)*pagination.pageSize]),
      pool.query('SELECT id,actor_email,target_email,action,detail,created_at FROM internal_account_events ORDER BY created_at DESC,id LIMIT $1 OFFSET $2',[historyPagination.pageSize,(historyPagination.page-1)*historyPagination.pageSize]),
      pool.query(`SELECT count(*) AS total,SUM(CASE WHEN COALESCE(s.status,'active')='active' THEN 1 ELSE 0 END) AS active,
        SUM(CASE WHEN s.status='suspended' THEN 1 ELSE 0 END) AS suspended,
        SUM(CASE WHEN u.role='Administrateur' AND COALESCE(s.status,'active')='active' THEN 1 ELSE 0 END) AS admins
        FROM internal_users u LEFT JOIN internal_user_state s ON s.user_id=u.id`),
    ]);
    return response({ users: users.rows, currentUserId: me.sub, events: events.rows, pagination, historyPagination, stats: stats.rows[0] });
  } catch (error) { return failure(error, req); }
}
export async function POST(req: Request) {
  try {
    const me = await administrator(req);
    const body = await input(req);
    const name = checkedName(body.name);
    if (!validRole(body.role)) throw new AccountError(translate('fr', 'server.messages.invalid.role'), 400, "server.messages.invalid.role");
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new AccountError(translate('fr', 'lib.mailhttp.invalid.email.address'), 400, "lib.mailhttp.invalid.email.address");
    const hash = await checkedPassword(body.password);
    const id = randomUUID();
    await mutateAccount(me.sub, { id, action: 'create', email, name, role: body.role, hash });
    return response({ created: true, id }, 201);
  } catch (error) { return failure(error, req); }
}
export async function PATCH(req: Request) {
  try {
    const me = await administrator(req);
    const body = await input(req);
    if (typeof body.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.id)) throw new AccountError(translate('fr', 'server.messages.invalid.account'), 400, "server.messages.invalid.account");
    const action = body.action ?? 'update';
    if (!['update','suspend','activate','reset-password','revoke-sessions'].includes(String(action))) throw new AccountError(translate('fr', 'ai.models.id.review.invalid.action'), 400, "ai.models.id.review.invalid.action");
    const mutation: AccountMutation = { id: body.id, action: action as AccountMutation['action'] };
    if (action === 'update') {
      if (!validRole(body.role)) throw new AccountError(translate('fr', 'server.messages.invalid.role'), 400, "server.messages.invalid.role");
      mutation.role = body.role;
      if (body.name !== undefined) mutation.name = checkedName(body.name);
    }
    if (action === 'reset-password') mutation.hash = await checkedPassword(body.password);
    await mutateAccount(me.sub, mutation);
    return response({ updated: true });
  } catch (error) { return failure(error, req); }
}
