import { translate } from '@/lib/translations';
import { pageSizeFor } from './pagination-config';
import { getSessionFromRequest } from '@/lib/auth/session';
import { getIdentityPool } from '@/lib/db';
import { ensureMailSchema } from '@/lib/mail-schema';
import { mailConfiguration } from '@/lib/mail-config';
export class MailAdminError extends Error { constructor(message: string, public status = 403) { super(message); } }
export async function mailAdmin(req: Request) {
  const user = await getSessionFromRequest(req); if (!user?.email) throw new MailAdminError(translate('en', 'lib.mailhttp.authentication.required'), 401);
  const r = await getIdentityPool().query("SELECT u.id FROM internal_users u LEFT JOIN internal_user_state s ON s.user_id=u.id WHERE u.id=$1 AND u.role='Administrateur' AND COALESCE(s.status,'active')='active'", [user.sub]);
  if (!r.rows.length) throw new MailAdminError(translate('en', 'lib.mailhttp.global.administrator.access.required'));
  return user;
}
export async function mailAdminData(req: Request) {
  const pageSize = pageSizeFor('mail');
  const user = await mailAdmin(req); await ensureMailSchema();
  const pool = getIdentityPool(), params = new URL(req.url).searchParams;
  const page = Number(params.get('page') ?? 0), status = params.get('status') ?? '';
  const statuses = ['queued','sending','accepted','delivered','bounced','complained','failed','expired','canceled'];
  if (!Number.isInteger(page) || page < 0 || page > 10000 || status && !statuses.includes(status)) throw new MailAdminError(translate('en', 'lib.mailhttp.invalid.filter'), 400);
  const rows = await pool.query('SELECT id,recipient,subject,kind,organization_id,status,attempts,last_error,created_at,accepted_at,delivered_at,provider_id FROM internal_mail_outbox WHERE ($1=\'\' OR status=$1) ORDER BY created_at DESC,id LIMIT $3 OFFSET $2', [status, page * pageSize, pageSize + 1]);
  const counts = await pool.query('SELECT status,count(*)::int AS n FROM internal_mail_outbox GROUP BY status');
  const heartbeat = (await pool.query("SELECT heartbeat_at FROM internal_mail_worker_state WHERE id='worker'")).rows[0]?.heartbeat_at ?? null;
  const config = mailConfiguration();
  return { items: rows.rows.slice(0, pageSize), hasMore: rows.rows.length > pageSize, counts: Object.fromEntries(counts.rows.map(r => [r.status, Number(r.n)])), heartbeat,
    testRecipient: user.email, configuration: { provider: config.provider, enabled: config.enabled, ready: config.ready, from: config.from,
      apiKeyReady: config.apiKeyReady, encryptionReady: config.encryptionReady, senderReady: config.senderReady, webhookReady: config.webhookReady, appUrlReady: config.appUrlReady } };
}
