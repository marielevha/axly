/** Explicit allowlist: never serialize process.env or credentials to the browser. */
export function environmentSummary(env: Record<string, string | undefined> = process.env) {
  const settings = [
    ['application', 'NODE_ENV', 'mode', 'development'],
    ['application', 'NEXT_PUBLIC_APP_URL', 'url', ''],
    ['application', 'AXLY_COMMUNITY_ONLY', 'boolean', 'false'],
    ['application', 'AXLY_BIND_HOST', 'host', '127.0.0.1'],
    ['database', 'DB_PROVIDER', 'mode', 'sqlite'],
    ['database', 'DATABASE_URL', 'secret', ''],
    ['database', 'SQLITE_PATH', 'secret', ''],
    ['mail', 'AXLY_MAIL_PROVIDER', 'mode', 'disabled'],
    ['mail', 'AXLY_MAIL_ENABLED', 'boolean', 'false'],
    ['mail', 'AXLY_MAIL_FROM', 'address', 'Axly <notifications@axly-prompt.com>'],
    ['mail', 'AXLY_MAIL_REPLY_TO', 'address', ''],
    ['mail', 'RESEND_API_KEY', 'secret', ''],
    ['mail', 'RESEND_WEBHOOK_SECRET', 'secret', ''],
    ['mail', 'AXLY_MAIL_ENCRYPTION_KEY', 'secret', ''],
    ['mail', 'AXLY_MAIL_URL', 'secret', ''],
    ['mail', 'AXLY_MAIL_TOKEN', 'secret', ''],
    ['billing', 'STRIPE_BILLING_MODE', 'mode', 'test'],
    ['billing', 'STRIPE_SECRET_KEY', 'secret', ''],
    ['billing', 'STRIPE_WEBHOOK_SECRET', 'secret', ''],
    ['support', 'SUPPORT_MERCHANT_COUNTRY', 'country', ''],
    ['support', 'SUPPORT_PAYPAL_MODE', 'mode', 'sandbox'],
    ['support', 'SUPPORT_PAYPAL_CLIENT_ID', 'secret', ''],
    ['support', 'SUPPORT_PAYPAL_CLIENT_SECRET', 'secret', ''],
    ['support', 'SUPPORT_PAYPAL_WEBHOOK_ID', 'secret', ''],
    ['support', 'SUPPORT_PAYPAL_ELIGIBILITY_CONFIRMED', 'boolean', 'false'],
    ['support', 'SUPPORT_STRIPE_SECRET_KEY', 'secret', ''],
    ['support', 'SUPPORT_STRIPE_WEBHOOK_SECRET', 'secret', ''],
    ['support', 'SUPPORT_STRIPE_ELIGIBILITY_CONFIRMED', 'boolean', 'false'],
  ] as const;
  return settings.map(([group, name, type, fallback]) => {
    const configured = Boolean(env[name]?.trim());
    const raw = env[name] || fallback;
    let value: string | null = null;
    if (type === 'boolean') value = raw === 'true' ? 'true' : 'false';
    if (type === 'mode' && /^(development|production|test|sandbox|live|resend|http|disabled|sqlite|postgres)$/.test(raw)) value = raw;
    if (type === 'host' && /^(127\.0\.0\.1|0\.0\.0\.0|localhost|::1)$/.test(raw)) value = raw;
    if (type === 'country' && /^[A-Z]{2}$/.test(raw)) value = raw;
    if (type === 'address' && raw.length <= 320 && !/[\r\n]/.test(raw) && /^[^<>]*<?[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>?$/.test(raw)) value = raw;
    if (type === 'url') {
      try {
        const url = new URL(raw);
        if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash) value = url.origin;
      } catch { /* Invalid values are never echoed. */ }
    }
    const options: Record<string, string[]> = { NODE_ENV: ['development', 'production', 'test'], DB_PROVIDER: ['postgres', 'sqlite'], AXLY_MAIL_PROVIDER: ['resend', 'http', 'disabled'], STRIPE_BILLING_MODE: ['test', 'live'], SUPPORT_PAYPAL_MODE: ['sandbox', 'live'], AXLY_BIND_HOST: ['127.0.0.1', '0.0.0.0', 'localhost', '::1'] };
    return { group, name, secret: type === 'secret', configured, value, defaulted: !configured && Boolean(fallback),
      editable: !['NODE_ENV', 'AXLY_MAIL_ENCRYPTION_KEY'].includes(name), type, options: type === 'boolean' ? ['true', 'false'] : options[name] ?? null };
  });
}

export class EnvironmentError extends Error {
  constructor(public code: string, public status = 400) { super(code); }
}

export function validateEnvironmentChanges(input: unknown): Record<string, string> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new EnvironmentError('invalid');
  const changes = input as Record<string, unknown>;
  const entries = Object.entries(changes);
  if (!entries.length || entries.length > 28) throw new EnvironmentError('invalid');
  const definitions = environmentSummary({});
  for (const [name, value] of entries) {
    const definition = definitions.find(row => row.name === name);
    if (!definition?.editable || typeof value !== 'string' || value.length > 4096 || /[\x00-\x1f\x7f]/.test(value) || (value.includes("'") && value.includes('"'))) throw new EnvironmentError('invalid');
    if (definition.options && !definition.options.includes(value)) throw new EnvironmentError('invalid');
    if (name === 'NEXT_PUBLIC_APP_URL' || name === 'AXLY_MAIL_URL') {
      try { const url = new URL(value); if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || (name === 'NEXT_PUBLIC_APP_URL' && url.pathname !== '/') || (process.env.NODE_ENV === 'production' && name === 'NEXT_PUBLIC_APP_URL' && url.protocol !== 'https:')) throw Error(); }
      catch { if (name !== 'AXLY_MAIL_URL' || value !== '') throw new EnvironmentError('invalid'); }
    }
    if (definition.type === 'address' && value && !environmentSummary({ [name]: value }).find(row => row.name === name)?.value) throw new EnvironmentError('invalid');
    if (name === 'AXLY_MAIL_FROM' && !value) throw new EnvironmentError('invalid');
    if (definition.type === 'country' && value && !/^[A-Z]{2}$/.test(value)) throw new EnvironmentError('invalid');
    if (name === 'DATABASE_URL') {
      try { const url = new URL(value); if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || !url.pathname.slice(1)) throw Error(); } catch { throw new EnvironmentError('invalid'); }
    }
    if (name === 'SQLITE_PATH' && (!value || value.includes('..'))) throw new EnvironmentError('invalid');
  }
  return changes as Record<string, string>;
}
