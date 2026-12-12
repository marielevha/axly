
import { translate } from "@/lib/translations";
import { NextResponse } from 'next/server';
import { mailAdmin, MailAdminError } from '@/lib/mail-admin';
import { EnvironmentError, validateEnvironmentChanges } from '@/lib/admin-environment';
import { readEnvironmentFile, writeEnvironmentFile } from '@/lib/admin-environment-file';
import { getRequestLang } from '@/lib/server-user';
import { isSameOrigin } from '@/lib/request-origin';
import { readMailJson, MailRequestError } from '@/lib/mail-http';
import { getIdentityPool } from '@/lib/db';
import { verifyPassword, tokenHash } from '@/lib/auth/internal';
import { randomUUID } from 'node:crypto';

export const dynamic = 'force-dynamic';
const headers = { 'cache-control': 'private, no-store', vary: 'Cookie' };
function failure(req: Request, error: unknown) {
  const status = error instanceof MailAdminError || error instanceof EnvironmentError || error instanceof MailRequestError ? error.status : 503;
  const code = error instanceof EnvironmentError ? error.code : status === 401 ? 'authentication' : status === 403 ? 'forbidden' : 'unavailable';
  const messages: Record<string, [string, string]> = {
    authentication: [translate('fr', "studio.sign.in.required"), translate('en', "studio.sign.in.required")], forbidden: [translate('fr', "app.api.admin.environment.route.global.administrator.access.required.or.origin.refused"), translate('en', "app.api.admin.environment.route.global.administrator.access.required.or.origin.refused")],
    invalid: [translate('fr', "app.api.admin.environment.route.a.value.is.invalid.or.this.setting.is"), translate('en', "app.api.admin.environment.route.a.value.is.invalid.or.this.setting.is")],
    password: [translate('fr', "app.api.admin.environment.route.incorrect.administrator.password"), translate('en', "app.api.admin.environment.route.incorrect.administrator.password")],
    exists: [translate('fr', "EnvironmentPanel.this.variable.already.exists.edit.it.in.the"), translate('en', "EnvironmentPanel.this.variable.already.exists.edit.it.in.the")],
    conflict: [translate('fr', "app.api.admin.environment.route.configuration.changed.or.another.save.is.in.progress"), translate('en', "app.api.admin.environment.route.configuration.changed.or.another.save.is.in.progress")],
    readonly: [translate('fr', "app.api.admin.environment.route.unable.to.save.check.permissions.for.env.and"), translate('en', "app.api.admin.environment.route.unable.to.save.check.permissions.for.env.and")],
    limited: [translate('fr', "app.api.admin.environment.route.too.many.attempts.try.again.in.fifteen.minutes"), translate('en', "app.api.admin.environment.route.too.many.attempts.try.again.in.fifteen.minutes")],
    unavailable: [translate('fr', "app.api.admin.environment.route.configuration.unavailable.try.again"), translate('en', "app.api.admin.environment.route.configuration.unavailable.try.again")],
  };
  return NextResponse.json({ error: (messages[code] ?? messages.unavailable)[getRequestLang(req) === 'fr' ? 0 : 1] }, { status, headers });
}
export async function GET(req: Request) {
  try {
    await mailAdmin(req);
    return NextResponse.json(await readEnvironmentFile(), { headers });
  } catch (error) { return failure(req, error); }
}
async function save(req: Request, create: boolean) {
  try {
    const admin = await mailAdmin(req);
    if (!isSameOrigin(req)) throw new EnvironmentError('forbidden', 403);
    const body = await readMailJson(req, 32768);
    if (typeof body.password !== 'string' || body.password.length > 128 || !body.password || typeof body.revision !== 'string' || !/^[a-f0-9]{64}$/.test(body.revision)) throw new EnvironmentError('invalid');
    const changes = validateEnvironmentChanges(body.changes);
    if (create && Object.keys(changes).length !== 1) throw new EnvironmentError('invalid');
    const pool = getIdentityPool(), now = new Date().toISOString();
    const limit = await pool.query(`INSERT INTO internal_auth_limits (key_hash,attempts,window_end) VALUES ($1,1,$2)
      ON CONFLICT(key_hash) DO UPDATE SET attempts=CASE WHEN internal_auth_limits.window_end<$3 THEN 1 ELSE internal_auth_limits.attempts+1 END,
      window_end=CASE WHEN internal_auth_limits.window_end<$3 THEN $2 ELSE internal_auth_limits.window_end END RETURNING attempts`,
    [tokenHash(`environment:${admin.sub}`), new Date(Date.now() + 900000).toISOString(), now]);
    if (Number(limit.rows[0]?.attempts) > 5) throw new EnvironmentError('limited', 429);
    const actor = (await pool.query('SELECT password_hash FROM internal_users WHERE id=$1', [admin.sub])).rows[0];
    if (!actor || !await verifyPassword(body.password, actor.password_hash)) throw new EnvironmentError('password', 403);
    await pool.query('INSERT INTO internal_account_events (id,actor_email,target_email,action,detail,created_at) VALUES ($1,$2,$2,$3,$4,$5)',
      [randomUUID(), admin.email, create ? 'environment-create-requested' : 'environment-update-requested', Object.keys(changes).sort().join(', '), now]);
    const result = await writeEnvironmentFile(changes, body.revision, undefined, create);
    return NextResponse.json(result, { headers, status: create ? 201 : 200 });
  } catch (error) { return failure(req, error); }
}
export async function PATCH(req: Request) { return save(req, false); }
export async function POST(req: Request) { return save(req, true); }
