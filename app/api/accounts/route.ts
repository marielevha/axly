import { NextResponse } from 'next/server';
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
  if (me?.role !== 'Administrateur') throw new AccountError('Accès administrateur requis.', 403);
  return me;
}
function failure(error: unknown) {
  if (error instanceof AccountError) return response({ error: error.message }, error.status);
  const dbError = error as { code?: string; errcode?: number };
  if (dbError.code === '23505' || dbError.errcode === 2067 || dbError.errcode === 1555) return response({ error: 'Un compte utilise déjà cette adresse e-mail.' }, 409);
  logger.error('accounts.failure', { error });
  return response({ error: 'La modification a échoué. Réessayez.' }, 500);
}
async function input(req: Request): Promise<Record<string, unknown>> {
  if (!isSameOrigin(req)) throw new AccountError('Origine refusée.', 403);
  if (Number(req.headers.get('content-length') ?? 0) > 8192) throw new AccountError('Requête trop volumineuse.', 413);
  try {
    const body: unknown = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body as Record<string, unknown>;
  } catch { throw new AccountError('Requête invalide.'); }
}
const validRole = (value: unknown): value is AccountRole => typeof value === 'string' && (ACCOUNT_ROLES as readonly string[]).includes(value);
function checkedName(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length < 2 || value.trim().length > 80) throw new AccountError('Le nom doit contenir entre 2 et 80 caractères.');
  return value.trim();
}
async function checkedPassword(value: unknown): Promise<string> {
  if (typeof value !== 'string' || value.length < 12 || value.length > 128) throw new AccountError('Le mot de passe doit contenir entre 12 et 128 caractères.');
  return passwordHash(value);
}
export async function GET(req: Request) {
  try {
    const me = await administrator(req);
    const pool = getDatabasePool();
    const [users, events] = await Promise.all([
      pool.query(`SELECT u.id,u.email,u.name,u.role,u.created_at,COALESCE(s.status,'active') AS status,s.last_login_at,
        p.team,p.title,(SELECT count(*) FROM internal_sessions sessions WHERE sessions.user_id=u.id AND sessions.expires_at > $1) AS session_count,
        (SELECT count(*) FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) prompts WHERE author_email=u.email) AS prompt_count
        FROM internal_users u LEFT JOIN internal_user_state s ON s.user_id=u.id LEFT JOIN profiles p ON p.email=u.email ORDER BY u.created_at DESC`, [new Date().toISOString()]),
      pool.query('SELECT id,actor_email,target_email,action,detail,created_at FROM internal_account_events ORDER BY created_at DESC LIMIT 100'),
    ]);
    return response({ users: users.rows, currentUserId: me.sub, events: events.rows });
  } catch (error) { return failure(error); }
}
export async function POST(req: Request) {
  try {
    const me = await administrator(req);
    const body = await input(req);
    const name = checkedName(body.name);
    if (!validRole(body.role)) throw new AccountError('Rôle invalide.');
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new AccountError('Adresse e-mail invalide.');
    const hash = await checkedPassword(body.password);
    const id = randomUUID();
    await mutateAccount(me.sub, { id, action: 'create', email, name, role: body.role, hash });
    return response({ created: true, id }, 201);
  } catch (error) { return failure(error); }
}
export async function PATCH(req: Request) {
  try {
    const me = await administrator(req);
    const body = await input(req);
    if (typeof body.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.id)) throw new AccountError('Compte invalide.');
    const action = body.action ?? 'update';
    if (!['update','suspend','activate','reset-password','revoke-sessions'].includes(String(action))) throw new AccountError('Action invalide.');
    const mutation: AccountMutation = { id: body.id, action: action as AccountMutation['action'] };
    if (action === 'update') {
      if (!validRole(body.role)) throw new AccountError('Rôle invalide.');
      mutation.role = body.role;
      if (body.name !== undefined) mutation.name = checkedName(body.name);
    }
    if (action === 'reset-password') mutation.hash = await checkedPassword(body.password);
    await mutateAccount(me.sub, mutation);
    return response({ updated: true });
  } catch (error) { return failure(error); }
}
