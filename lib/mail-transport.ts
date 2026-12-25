
import { translate } from "@/lib/translations";
import { randomUUID } from 'node:crypto';
import { getIdentityPool } from '@/lib/db';
import { activeWorkspace } from '@/lib/workspace-context';
import { tokenHash } from '@/lib/auth/internal';
import { mailConfiguration } from '@/lib/mail-config';
import { ensureMailSchema } from '@/lib/mail-schema';
import { mailPreferences, unsubscribeToken, type MailChannel } from '@/lib/mail-preferences';
import { encryptMail, type MailPayload } from '@/lib/mail-delivery';
import { escapeMail } from '@/lib/mail-templates';
import type { Lang } from '@/lib/language';
import { communityOnlyEnabled } from '@/lib/app-features';
export interface SendMailOptions {
  to: string; subject: string; html: string; text: string; replyTo?: string;
  kind?: 'security' | 'invitation' | 'notification' | 'transactional' | 'contact' | 'test'; lang?: Lang; organizationId?: string;
  actorId?: string;
  channel?: MailChannel; reference?: { type: 'auth' | 'invitation'; id: string }; dedupeKey?: string; expiresAt?: string;
}
export async function submitMail(options: SendMailOptions): Promise<boolean> {
  try {
    const config = mailConfiguration(), to = options.to.trim().toLowerCase();
    if (!config.ready || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || to.length > 254 || /[\r\n]/.test(options.subject) || options.subject.length > 500) return false;
    await ensureMailSchema();
    const pool = getIdentityPool(), workspace = activeWorkspace();
    const organizationId = options.organizationId ?? workspace?.id ?? null;
    if (organizationId && communityOnlyEnabled()) return false;
    const kind = options.kind ?? 'notification', channel = options.channel ?? (organizationId ? 'teams' : 'community');
    const user = (await pool.query("SELECT u.id FROM internal_users u LEFT JOIN internal_user_state s ON s.user_id=u.id WHERE u.email=$1 AND COALESCE(s.status,'active')='active'", [to])).rows[0];
    if (organizationId && kind !== 'invitation' && (!user || !(await pool.query("SELECT user_id FROM organization_memberships WHERE organization_id=$1 AND user_id=$2 AND status='active'", [organizationId, user.id])).rows.length)) return false;
    if (kind === 'notification' && (!user || !(await mailPreferences(user.id))[channel])) return false;
    const id = randomUUID(), time = new Date().toISOString();
    let html = options.html, text = options.text; const headers: Record<string, string> = {};
    if (kind === 'notification' && user) {
      const base = new URL(process.env.NEXT_PUBLIC_APP_URL ?? '');
      if (base.protocol !== 'https:' && process.env.NODE_ENV === 'production') return false;
      const token = await unsubscribeToken(user.id, channel);
      const link = new URL('/mail/unsubscribe', base); link.hash = 'token=' + token;
      const api = new URL('/api/mail/unsubscribe', base); api.searchParams.set('token', token);
      const label = translate(options.lang, "mail.transport.manage.notifications.or.unsubscribe");
      const footer = `<p style="font:12px Arial,sans-serif"><a href="${escapeMail(link.toString())}">${label}</a></p>`;
      html = html.includes('</body>') ? html.replace('</body>', footer + '</body>') : html + footer;
      text += `\n\n${label}: ${link}`;
      headers['List-Unsubscribe'] = `<${api}>`; headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
    }
    const reply = options.replyTo ?? config.replyTo;
    if (reply && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reply) || /[\r\n]/.test(reply))) return false;
    if (config.provider === 'http') {
      const res = await fetch(process.env.AXLY_MAIL_URL!, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000), headers: { authorization: `Bearer ${process.env.AXLY_MAIL_TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify({ to, subject: options.subject, html, text, replyTo: reply, ...(Object.keys(headers).length ? { headers } : {}) }) });
      return res.ok;
    }
    const payload: MailPayload = { from: config.from, to: [to], subject: options.subject, html, text, ...(reply ? { reply_to: reply } : {}), ...(Object.keys(headers).length ? { headers } : {}) };
    const expires = Math.min(Date.now() + 23 * 3600000, options.expiresAt ? Date.parse(options.expiresAt) : Infinity);
    if (!Number.isFinite(expires) || expires <= Date.now()) return false;
    const dedupe = tokenHash([kind, to, options.dedupeKey ?? options.reference?.id ?? id].join(':'));
    const inserted = await pool.query("INSERT INTO internal_mail_outbox (id,dedupe_key,recipient,subject,kind,organization_id,user_id,channel,reference_type,reference_id,payload,status,next_attempt_at,created_at,expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'queued',$12,$12,$13) ON CONFLICT(dedupe_key) DO NOTHING RETURNING id",
      [id, dedupe, to, organizationId ? 'Internal Teams notification' : options.subject, kind, organizationId, options.actorId ?? user?.id ?? null, channel, options.reference?.type ?? null, options.reference?.id ?? null, encryptMail(id, payload), time, new Date(expires).toISOString()]);
    if (!inserted.rows.length) {
      const existing = (await pool.query('SELECT status FROM internal_mail_outbox WHERE dedupe_key=$1', [dedupe])).rows[0];
      return !!existing && ['queued','sending','accepted','delivered'].includes(existing.status);
    }
    return true; // Durable submission, never a claim that delivery has already occurred.
  } catch { return false; }
}
