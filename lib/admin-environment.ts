import { paginationSettings } from './pagination-config';
/** Only known safe values are displayed; custom file variables expose metadata only. */
export function canManageCustomEnvironmentName(name: string) {
  if (!/^[A-Z][A-Z0-9_]{0,127}$/.test(name)) return false;
  if (/^(NODE_|NEXT_PRIVATE_|AXLY_TEST_|AXLY_AGENT_|AXLY_SANDBOX_|LD_|DYLD_|NPM_|UV_|PYTHON|GIT_|BASH)/.test(name)) return false;
  return !['PATH', 'PATHEXT', 'COMSPEC', 'SYSTEMROOT', 'WINDIR', 'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'TMP', 'TEMP', 'TMPDIR', 'SHELL', 'ENV', 'OPENSSL_CONF', 'OPENSSL_MODULES', 'SSL_CERT_FILE', 'SSL_CERT_DIR', 'NEXT_RUNTIME'].includes(name);
}
export function environmentSummary(env: Record<string, string | undefined> = process.env, customNames: string[] = []) {
  const settings = [
    ...Object.values(paginationSettings).map(([name, fallback]) => ['application', name, 'text', String(fallback)]),
    ['application', 'NODE_ENV', 'mode', 'development'],
    ['application', 'NEXT_PUBLIC_APP_URL', 'url', ''],
    ['application', 'AXLY_COMMUNITY_ONLY', 'boolean', 'false'],
    ['application', 'NEXT_PUBLIC_GA_ENABLED', 'boolean', 'false'],
    ['application', 'NEXT_PUBLIC_GA_MEASUREMENT_ID', 'text', ''],
    ['application', 'GA_ENHANCED_MEASUREMENT_DISABLED', 'boolean', 'false'],
    ['application', 'AXLY_GA_DEVELOPMENT_ENABLED', 'boolean', 'false'],
    ['support', 'AXLY_SUPPORT_ENABLED', 'boolean', 'false'],
    ['application', 'AXLY_BIND_HOST', 'host', '127.0.0.1'],
    ['application', 'AUTH_SESSION_IDLE_SECONDS', 'text', '7200'],
    ['application', 'AUTH_SESSION_REMEMBER_IDLE_SECONDS', 'text', '86400'],
    ['application', 'AUTH_SESSION_MAX_AGE_SECONDS', 'text', '604800'],
    ['application', 'LEGAL_OPERATOR_NAME', 'text', 'Axly'],
    ['application', 'LEGAL_SHOW_PUBLISHER', 'boolean', 'true'],
    ['application', 'LEGAL_OPERATOR_ADDRESS', 'text', ''],
    ['application', 'LEGAL_REGISTRATION_ID', 'text', ''],
    ['application', 'LEGAL_CONTACT_EMAIL', 'address', ''],
    ['mail', 'CONTACT_RECIPIENT_EMAIL', 'address', ''],
    ['application', 'LEGAL_HOSTING_PROVIDER', 'text', ''],
    ['application', 'LEGAL_HOSTING_COUNTRY', 'text', ''],
    ['application', 'LEGAL_RETENTION_DETAILS', 'text', ''],
    ['application', 'LEGAL_CNDP_REFERENCE', 'text', ''],
    ['application', 'LEGAL_REFUND_GUARANTEE_DAYS', 'text', '14'],
    ['database', 'DB_PROVIDER', 'mode', 'sqlite'],
    ['database', 'DATABASE_URL', 'secret', ''],
    ['database', 'WORKSPACE_DATABASE_URL', 'secret', ''],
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
    ['billing', 'BILLING_PROVIDER', 'mode', 'stripe'],
    ['billing', 'CREEM_ENVIRONMENT', 'mode', ''],
    ['billing', 'CREEM_API_KEY', 'secret', ''],
    ['billing', 'CREEM_WEBHOOK_SECRET', 'secret', ''],
    ['billing', 'CREEM_STARTER_MONTHLY_PRODUCT_ID', 'secret', ''],
    ['billing', 'CREEM_TEAM_MONTHLY_PRODUCT_ID', 'secret', ''],
    ['billing', 'PADDLE_ENVIRONMENT', 'mode', ''],
    ['billing', 'PADDLE_API_KEY', 'secret', ''],
    ['billing', 'PADDLE_CLIENT_TOKEN', 'secret', ''],
    ['billing', 'PADDLE_WEBHOOK_SECRET', 'secret', ''],
    ['billing', 'PADDLE_STARTER_MONTHLY_PRICE_ID', 'secret', ''],
    ['billing', 'PADDLE_TEAM_MONTHLY_PRICE_ID', 'secret', ''],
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
  const known = settings.map(([group, name, type, fallback]) => {
    const configured = Boolean(env[name]?.trim());
    const raw = env[name] || fallback;
    let value: string | null = null;
    if (type === 'text' && raw.length <= 1000 && !/[\r\n]/.test(raw)) value = raw;
    if (type === 'boolean') value = raw === 'true' ? 'true' : 'false';
    if (type === 'mode' && /^(development|production|test|sandbox|live|resend|http|disabled|sqlite|postgres|stripe|paddle|creem)$/.test(raw)) value = raw;
    if (type === 'host' && /^(127\.0\.0\.1|0\.0\.0\.0|localhost|::1)$/.test(raw)) value = raw;
    if (type === 'country' && /^[A-Z]{2}$/.test(raw)) value = raw;
    if (type === 'address' && raw.length <= 320 && !/[\r\n]/.test(raw) && /^[^<>]*<?[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>?$/.test(raw)) value = raw;
    if (type === 'url') {
      try {
        const url = new URL(raw);
        if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash) value = url.origin;
      } catch { /* Invalid values are never echoed. */ }
    }
    const options: Record<string, string[]> = { BILLING_PROVIDER: ['stripe', 'paddle', 'creem'], CREEM_ENVIRONMENT: ['test', 'live'], PADDLE_ENVIRONMENT: ['sandbox', 'production'], NODE_ENV: ['development', 'production', 'test'], DB_PROVIDER: ['postgres', 'sqlite'], AXLY_MAIL_PROVIDER: ['resend', 'http', 'disabled'], STRIPE_BILLING_MODE: ['test', 'live'], SUPPORT_PAYPAL_MODE: ['sandbox', 'live'], AXLY_BIND_HOST: ['127.0.0.1', '0.0.0.0', 'localhost', '::1'] };
    return { group, name, secret: type === 'secret', configured, value, defaulted: !configured && Boolean(fallback),
      editable: !['NODE_ENV', 'AXLY_MAIL_ENCRYPTION_KEY'].includes(name), type, options: type === 'boolean' ? ['true', 'false'] : options[name] ?? null };
  });
  const names = new Set(known.map(row => row.name as string));
  const custom = [...new Set(customNames)].filter(name => !names.has(name)).sort().map(name => ({
    group: 'custom' as const, name, secret: true, configured: Boolean(env[name]?.trim()), value: null,
    defaulted: false, editable: canManageCustomEnvironmentName(name), type: 'secret' as const, options: null,
  }));
  return [...known, ...custom];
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
    if ((definition ? !definition.editable : !canManageCustomEnvironmentName(name)) || typeof value !== 'string' || value.length > 4096 || /[\x00-\x1f\x7f]/.test(value) || (value.includes("'") && value.includes('"'))) throw new EnvironmentError('invalid');
    if (!definition) continue;
    if (definition.options && !definition.options.includes(value)) throw new EnvironmentError('invalid');
    if (name === 'NEXT_PUBLIC_APP_URL' || name === 'AXLY_MAIL_URL') {
      try { const url = new URL(value); if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || (name === 'NEXT_PUBLIC_APP_URL' && url.pathname !== '/') || (process.env.NODE_ENV === 'production' && name === 'NEXT_PUBLIC_APP_URL' && url.protocol !== 'https:')) throw Error(); }
      catch { if (name !== 'AXLY_MAIL_URL' || value !== '') throw new EnvironmentError('invalid'); }
    }
    if (definition.type === 'address' && value && !environmentSummary({ [name]: value }).find(row => row.name === name)?.value) throw new EnvironmentError('invalid');
    if (name === 'AXLY_MAIL_FROM' && !value) throw new EnvironmentError('invalid');
    if (name.startsWith('AXLY_PAGE_SIZE_') && (!/^\d+$/.test(value) || Number(value)<1 || Number(value)>100)) throw new EnvironmentError('invalid');
    if (name === 'NEXT_PUBLIC_GA_MEASUREMENT_ID' && value && !/^G-[A-Z0-9]{5,20}$/.test(value)) throw new EnvironmentError('invalid');
    if (name === 'LEGAL_REFUND_GUARANTEE_DAYS' && (!/^\d{1,2}$/.test(value) || Number(value)>90)) throw new EnvironmentError('invalid');
    if (['AUTH_SESSION_IDLE_SECONDS','AUTH_SESSION_REMEMBER_IDLE_SECONDS','AUTH_SESSION_MAX_AGE_SECONDS'].includes(name) && (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value)<60 || Number(value)>365*86400)) throw new EnvironmentError('invalid');
    if (definition.type === 'country' && value && !/^[A-Z]{2}$/.test(value)) throw new EnvironmentError('invalid');
    if (name === 'DATABASE_URL' || (name === 'WORKSPACE_DATABASE_URL' && value)) {
      try { const url = new URL(value); if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || !url.pathname.slice(1)) throw Error(); } catch { throw new EnvironmentError('invalid'); }
    }
    if (name === 'SQLITE_PATH' && (!value || value.includes('..'))) throw new EnvironmentError('invalid');
  }
  return changes as Record<string, string>;
}
