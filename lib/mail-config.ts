export type MailProvider = 'resend' | 'http' | 'disabled';
export const MAIL_FROM_DEFAULT = 'Axly <notifications@axly-prompt.com>';
export function mailConfiguration() {
  const provider: MailProvider = process.env.AXLY_MAIL_PROVIDER === 'resend' ? 'resend' : process.env.AXLY_MAIL_PROVIDER === 'http' || !process.env.AXLY_MAIL_PROVIDER && process.env.AXLY_MAIL_URL ? 'http' : 'disabled';
  const enabled = process.env.AXLY_MAIL_ENABLED === 'true' || process.env.AXLY_MAIL_ENABLED === undefined && provider === 'http';
  const from = process.env.AXLY_MAIL_FROM || MAIL_FROM_DEFAULT;
  const key = process.env.AXLY_MAIL_ENCRYPTION_KEY ?? '';
  const encryptionReady = /^[A-Za-z0-9+/]{43}=$/.test(key) && Buffer.from(key, 'base64').length === 32;
  const senderReady = from.length <= 320 && !/[\r\n]/.test(from) && /^[^<>]*<?[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>?$/.test(from);
  const apiKeyReady = Boolean(process.env.RESEND_API_KEY);
  let appUrlReady = false;
  try { const url = new URL(process.env.NEXT_PUBLIC_APP_URL ?? ''); appUrlReady = !url.username && !url.password && (url.protocol === 'https:' || process.env.NODE_ENV !== 'production' && url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname)); } catch {}
  return { provider, enabled, from, encryptionReady, senderReady, apiKeyReady, appUrlReady,
    ready: enabled && (provider === 'resend' ? apiKeyReady && encryptionReady && senderReady && appUrlReady : provider === 'http' && Boolean(process.env.AXLY_MAIL_URL && process.env.AXLY_MAIL_TOKEN)),
    webhookReady: Boolean(process.env.RESEND_WEBHOOK_SECRET), replyTo: process.env.AXLY_MAIL_REPLY_TO || undefined };
}
export const mailReady = () => mailConfiguration().ready;
