import { randomUUID } from 'node:crypto';
import { getIdentityPool } from '@/lib/db';
import { identityTransaction, type IdentityQuery, type IdentityResult } from '@/lib/identity-transaction';
import { tokenHash } from '@/lib/auth/internal';
import { ensureMailSchema } from '@/lib/mail-schema';
import { mailConfiguration } from '@/lib/mail-config';
import { decryptMail, deliverResend, type MailPayload } from '@/lib/mail-delivery';
import { mailPreferences } from '@/lib/mail-preferences';
import { logger } from '@/lib/logger';
import { communityOnlyEnabled } from '@/lib/app-features';
import {contactRecipient} from '@/lib/contact-config';

const now = () => new Date().toISOString();
async function allowed(job: Record<string, unknown>) {
  const pool = getIdentityPool();
  if (job.organization_id && communityOnlyEnabled()) return false;
  if ((await pool.query('SELECT recipient_hash FROM internal_mail_suppressions WHERE recipient_hash=$1', [tokenHash(String(job.recipient).toLowerCase())])).rows.length) return false;
  if (job.kind === 'contact' && (job.organization_id || !contactRecipient() || job.recipient !== contactRecipient())) return false;
  if (job.kind === 'test' && (!job.user_id || !(await pool.query("SELECT u.id FROM internal_users u LEFT JOIN internal_user_state s ON s.user_id=u.id WHERE u.id=$1 AND u.role='Administrateur' AND COALESCE(s.status,'active')='active'", [job.user_id])).rows.length)) return false;
  if (job.reference_type === 'auth') {
    const r = await pool.query(`SELECT u.password_hash,t.credential_hash FROM internal_auth_tokens t JOIN internal_users u ON u.id=t.user_id LEFT JOIN internal_user_state s ON s.user_id=u.id
      WHERE t.token_hash=$1 AND t.email=$2 AND t.used_at IS NULL AND t.expires_at>$3 AND COALESCE(s.status,'active')='active'`, [job.reference_id, job.recipient, now()]);
    if (!r.rows[0] || tokenHash(r.rows[0].password_hash) !== r.rows[0].credential_hash) return false;
  }
  if (job.reference_type === 'invitation') {
    const r = await pool.query("SELECT i.id FROM organization_invitations i JOIN organizations o ON o.id=i.organization_id WHERE i.token_hash=$1 AND i.email=$2 AND i.expires_at>$3 AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND o.status='active'", [job.reference_id, job.recipient, now()]);
    if (!r.rows.length) return false;
  }
  if (job.kind === 'notification' || job.kind === 'transactional') {
    if (!job.user_id || (job.kind === 'notification' && !(await mailPreferences(String(job.user_id)))[job.channel as 'community' | 'teams'])) return false;
    const user = await pool.query("SELECT u.id FROM internal_users u LEFT JOIN internal_user_state s ON s.user_id=u.id WHERE u.id=$1 AND u.email=$2 AND COALESCE(s.status,'active')='active'", [job.user_id, job.recipient]);
    if (!user.rows.length) return false;
    if (job.organization_id && !(await pool.query("SELECT m.user_id FROM organization_memberships m JOIN organizations o ON o.id=m.organization_id WHERE m.organization_id=$1 AND m.user_id=$2 AND m.status='active' AND o.status='active'", [job.organization_id, job.user_id])).rows.length) return false;
  }
  return true;
}
async function claim() {
  const lease = randomUUID(), time = now();
  return identityTransaction((function* (): Generator<IdentityQuery, Record<string, unknown> | null, IdentityResult> {
    yield { sql: "UPDATE internal_mail_outbox SET status='expired',payload=NULL,lease_id=NULL,lease_until=NULL,last_error='queue_expired' WHERE (status='queued' OR (status='sending' AND lease_until<$1)) AND expires_at<=$1", params: [time] };
    yield { sql: "UPDATE internal_mail_outbox SET status='failed',payload=NULL,lease_id=NULL,lease_until=NULL,last_error='retry_exhausted' WHERE status='sending' AND lease_until<$1 AND attempts>=8", params: [time] };
    const r = yield { sql: "SELECT * FROM internal_mail_outbox WHERE (status='queued' OR (status='sending' AND lease_until<$1)) AND next_attempt_at<=$1 AND expires_at>$1 AND attempts<8 ORDER BY created_at,id LIMIT 1", params: [time] };
    if (!r.rows[0]) return null;
    const job = r.rows[0];
    yield { sql: "UPDATE internal_mail_outbox SET status='sending',lease_id=$1,lease_until=$2,attempts=attempts+1 WHERE id=$3", params: [lease, new Date(Date.now() + 60000).toISOString(), job.id] };
    return { ...job, lease_id: lease, attempts: Number(job.attempts) + 1 };
  })());
}
const providerStatuses: Record<string, { status: string; priority: number }> = {
  'email.sent': { status: 'accepted', priority: 1 }, 'email.delivery_delayed': { status: 'accepted', priority: 2 },
  'email.delivered': { status: 'delivered', priority: 3 }, 'email.failed': { status: 'failed', priority: 4 },
  'email.suppressed': { status: 'bounced', priority: 5 }, 'email.bounced': { status: 'bounced', priority: 5 }, 'email.complained': { status: 'complained', priority: 6 },
};
export async function applyMailEvents(providerId: string) {
  const pool = getIdentityPool();
  const events = await pool.query('SELECT event_type,event_at FROM internal_mail_events WHERE provider_id=$1 ORDER BY event_at,id', [providerId]);
  for (const event of events.rows) {
    const mapped = providerStatuses[event.event_type]; if (!mapped) continue;
    await pool.query(`UPDATE internal_mail_outbox SET status=$1,event_priority=$2,event_at=$3,
      delivered_at=CASE WHEN $1='delivered' THEN $3 ELSE delivered_at END,
      last_error=CASE WHEN $1 IN ('bounced','complained','failed') THEN $5 ELSE NULL END
      WHERE provider_id=$4 AND (event_priority<$2 OR (event_priority=$2 AND (event_at IS NULL OR event_at<$3)))`, [mapped.status, mapped.priority, event.event_at, providerId, event.event_type]);
    if (['bounced','complained'].includes(mapped.status)) {
      const r = await pool.query('SELECT recipient FROM internal_mail_outbox WHERE provider_id=$1', [providerId]);
      if (r.rows[0]) await pool.query('INSERT INTO internal_mail_suppressions (recipient_hash,reason,created_at) VALUES ($1,$2,$3) ON CONFLICT(recipient_hash) DO NOTHING', [tokenHash(String(r.rows[0].recipient).toLowerCase()), mapped.status, now()]);
    }
  }
}
export async function processMailQueue(limit = 10, fetcher: typeof fetch = fetch) {
  await ensureMailSchema();
  const pool = getIdentityPool();
  await pool.query("INSERT INTO internal_mail_worker_state (id,heartbeat_at) VALUES ('worker',$1) ON CONFLICT(id) DO UPDATE SET heartbeat_at=excluded.heartbeat_at", [now()]);
  await pool.query("UPDATE internal_mail_outbox SET status='expired',payload=NULL,lease_id=NULL,lease_until=NULL,last_error='queue_expired' WHERE (status='queued' OR (status='sending' AND lease_until<$1)) AND expires_at<=$1", [now()]);
  const configuration = mailConfiguration();
  if (!configuration.ready || configuration.provider !== 'resend') return { processed: 0, ready: false };
  let processed = 0;
  for (let i = 0; i < Math.max(1, Math.min(limit, 50)); i++) {
    const job = await claim(); if (!job) break; processed++;
    if (!await allowed(job)) {
      await pool.query("UPDATE internal_mail_outbox SET status='canceled',payload=NULL,lease_id=NULL,lease_until=NULL,last_error='recipient_or_reference_inactive' WHERE id=$1 AND lease_id=$2", [job.id, job.lease_id]); logger.info('mail.canceled', { mailId: String(job.id), reason: 'recipient_or_reference_inactive' }); continue;
    }
    let payload: MailPayload;
    try { payload = decryptMail(String(job.id), String(job.payload)); }
    catch (error) { logger.error('mail.payload_unreadable', { mailId: String(job.id), error, hint: 'AXLY_MAIL_ENCRYPTION_KEY differs from the key used to queue this message' }); await pool.query("UPDATE internal_mail_outbox SET status='queued',attempts=attempts-1,next_attempt_at=$1,lease_id=NULL,lease_until=NULL,last_error='payload_unreadable' WHERE id=$2 AND lease_id=$3", [new Date(Date.now()+60000).toISOString(), job.id, job.lease_id]); continue; }
    const result = await deliverResend(String(job.id), payload, fetcher);
    if (result.accepted) {
      await pool.query("UPDATE internal_mail_outbox SET status='accepted',provider_id=$1,accepted_at=$2,payload=NULL,lease_id=NULL,lease_until=NULL,last_error=NULL WHERE id=$3 AND lease_id=$4", [result.providerId, now(), job.id, job.lease_id]);
      logger.info('mail.accepted', { mailId: String(job.id), providerId: result.providerId, attempts: Number(job.attempts) });
      await applyMailEvents(result.providerId);
    } else {
      const retry = result.retry && Number(job.attempts) < 8;
      const delay = result.delay ?? Math.min(21600000, 30000 * 2 ** Number(job.attempts));
      await pool.query('UPDATE internal_mail_outbox SET status=$1,last_error=$2,next_attempt_at=$3,payload=CASE WHEN $1=\'queued\' THEN payload ELSE NULL END,lease_id=NULL,lease_until=NULL WHERE id=$4 AND lease_id=$5',
        [retry ? 'queued' : 'failed', result.error, new Date(Date.now() + delay).toISOString(), job.id, job.lease_id]);
      (retry ? logger.warn : logger.error)(retry ? 'mail.retry_scheduled' : 'mail.failed', { mailId: String(job.id), reason: result.error, attempts: Number(job.attempts), nextAttemptInMs: retry ? delay : undefined });
    }
  }
  // Keep operational metadata for 90 days; message bodies are discarded on acceptance or terminal failure.
  const retention = new Date(Date.now() - 90 * 86400000).toISOString();
  await pool.query('DELETE FROM internal_mail_events WHERE created_at<$1', [retention]);
  await pool.query("DELETE FROM internal_mail_outbox WHERE created_at<$1 AND status NOT IN ('queued','sending')", [retention]);
  return { processed, ready: true };
}
