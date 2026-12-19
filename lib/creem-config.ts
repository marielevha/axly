/** Secrets in this module must never be serialized into browser props. */
export function creemConfiguration() {
  const environment = process.env.CREEM_ENVIRONMENT;
  if (environment !== 'test' && environment !== 'live') throw new Error('CREEM_ENVIRONMENT must explicitly be test or live.');
  const apiKey = process.env.CREEM_API_KEY ?? '', secret = process.env.CREEM_WEBHOOK_SECRET ?? '';
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? '';
  const products = { starter: process.env.CREEM_STARTER_MONTHLY_PRODUCT_ID ?? '', team: process.env.CREEM_TEAM_MONTHLY_PRODUCT_ID ?? '' };
  const validUrl = (() => { try { const u = new URL(appUrl); return !u.username && !u.password && !u.search && !u.hash && u.pathname === '/' && (u.protocol === 'https:' || (environment === 'test' && u.protocol === 'http:' && ['localhost','127.0.0.1'].includes(u.hostname))); } catch { return false; } })();
  const keyMode = environment === 'test' ? apiKey.startsWith('creem_test_') : apiKey.startsWith('creem_') && !apiKey.startsWith('creem_test_');
  return { environment, mode: environment === 'test' ? 'test' as const : 'live' as const, objectMode: environment === 'test' ? 'test' : 'prod', binding: `creem:${environment}`, apiKey, secret, appUrl, products,
    baseUrl: environment === 'test' ? 'https://test-api.creem.io/v1' : 'https://api.creem.io/v1',
    ready: validUrl && keyMode && Boolean(secret) && Object.values(products).every(id => /^prod_[A-Za-z0-9]+$/.test(id)) && products.starter !== products.team };
}
