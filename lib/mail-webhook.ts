import { translate } from '@/lib/translations';
import { mcpLanguage } from '@/lib/mcp-localization';
import { logger } from '@/lib/logger';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { ensureMailSchema } from '@/lib/mail-schema';
import { getIdentityPool } from '@/lib/db';
import { applyMailEvents } from '@/lib/mail-queue';
export function verifyMailWebhook(payload: string, headers: Headers, secret = process.env.RESEND_WEBHOOK_SECRET ?? '') {
  const id = headers.get('svix-id') ?? '', timestamp = headers.get('svix-timestamp') ?? '', signatures = headers.get('svix-signature') ?? '';
  if (!secret.startsWith('whsec_') || !id || id.length > 200 || !/^\d+$/.test(timestamp) || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300 || signatures.length > 2000) return false;
  const key = Buffer.from(secret.slice(6), 'base64'); if (key.length < 16) return false;
  const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${payload}`).digest();
  return signatures.split(' ').some(value => { if (!value.startsWith('v1,')) return false; const signature = Buffer.from(value.slice(3), 'base64'); return signature.length === expected.length && timingSafeEqual(signature, expected); });
}
export async function mailWebhook(req: Request) {
  if (!process.env.RESEND_WEBHOOK_SECRET) return Response.json({ error: translate(mcpLanguage(req), 'mail.webhookUnavailable') }, { status: 503 });
  try {
    const reader = req.body?.getReader(); if (!reader) return new Response(null, { status: 400 });
    const parts: Uint8Array[] = []; let size = 0;
    while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > 65536) { await reader.cancel(); return new Response(null, { status: 413 }); } parts.push(value); }
    const raw = Buffer.concat(parts).toString('utf8');
    if (!verifyMailWebhook(raw, req.headers)) return new Response(null, { status: 400 });
    let event; try { event = JSON.parse(raw); } catch { return new Response(null, { status: 400 }); }
    const supported = ['email.sent','email.delivery_delayed','email.delivered','email.failed','email.bounced','email.complained','email.suppressed'];
    if (!supported.includes(event?.type)) return Response.json({ received: true });
    const providerId = event.data?.email_id, time = new Date(event.created_at);
    if (typeof providerId !== 'string' || !providerId || providerId.length > 200 || !Number.isFinite(time.getTime()) || time.getTime() > Date.now() + 300000) return new Response(null, { status: 400 });
    await ensureMailSchema();
    await getIdentityPool().query('INSERT INTO internal_mail_events (id,provider_id,event_type,event_at,created_at) VALUES ($1,$2,$3,$4,$5) ON CONFLICT(id) DO NOTHING', [req.headers.get('svix-id'), providerId, event.type, time.toISOString(), new Date().toISOString()]);
    await applyMailEvents(providerId);
    return Response.json({ received: true });
  } catch (error) { logger.error('mail.webhook_failed', { error }); return Response.json({ error: translate(mcpLanguage(req), 'mail.webhookTemporarilyUnavailable') }, { status: 503 }); }
}
