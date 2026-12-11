import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { mailConfiguration } from '@/lib/mail-config';
export interface MailPayload { from: string; to: string[]; subject: string; html: string; text: string; reply_to?: string; headers?: Record<string, string> }
export function encryptMail(id: string, payload: MailPayload): string {
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', Buffer.from(process.env.AXLY_MAIL_ENCRYPTION_KEY!, 'base64'), iv);
  cipher.setAAD(Buffer.from(id)); const body = Buffer.concat([cipher.update(JSON.stringify(payload)), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map(b => b.toString('base64')).join('.');
}
export function decryptMail(id: string, value: string): MailPayload {
  const [iv, tag, body] = value.split('.').map(b => Buffer.from(b, 'base64'));
  const cipher = createDecipheriv('aes-256-gcm', Buffer.from(process.env.AXLY_MAIL_ENCRYPTION_KEY!, 'base64'), iv);
  cipher.setAAD(Buffer.from(id)); cipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([cipher.update(body), cipher.final()]).toString('utf8'));
}
export type DeliveryResult = { accepted: true; providerId: string } | { accepted: false; retry: boolean; error: string; delay?: number };
export async function deliverResend(id: string, payload: MailPayload, fetcher: typeof fetch = fetch): Promise<DeliveryResult> {
  if (!mailConfiguration().ready) return { accepted: false, retry: true, error: 'configuration_unavailable' };
  try {
    const response = await fetcher('https://api.resend.com/emails', { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json', 'Idempotency-Key': `axly/${id}` }, body: JSON.stringify(payload) });
    if (!response.ok) {
      const delay = Number(response.headers.get('retry-after')) * 1000;
      return { accepted: false, retry: [408,409,429].includes(response.status) || response.status >= 500, error: `provider_http_${response.status}`,
        ...(Number.isFinite(delay) && delay > 0 ? { delay: Math.min(delay, 21600000) } : {}) };
    }
    const result = await response.json();
    if (typeof result.id !== 'string' || result.id.length > 200) return { accepted: false, retry: true, error: 'provider_response_invalid' };
    return { accepted: true, providerId: result.id };
  } catch { return { accepted: false, retry: true, error: 'provider_connection_failed' }; }
}
