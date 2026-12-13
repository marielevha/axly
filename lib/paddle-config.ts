/** Server configuration. Only publicPaddleConfiguration may be sent to a browser. */
export function paddleSelected() {
  const provider = process.env.BILLING_PROVIDER ?? 'stripe';
  if (!['stripe','paddle'].includes(provider)) throw new Error('BILLING_PROVIDER must be stripe or paddle.');
  return provider === 'paddle';
}
export function paddleConfiguration() {
  const environment = process.env.PADDLE_ENVIRONMENT;
  if (environment !== 'sandbox' && environment !== 'production') throw new Error('PADDLE_ENVIRONMENT must explicitly be sandbox or production.');
  const token = process.env.PADDLE_CLIENT_TOKEN ?? '';
  const apiKey = process.env.PADDLE_API_KEY ?? '';
  const secret = process.env.PADDLE_WEBHOOK_SECRET ?? '';
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? '';
  const prices = { starter: process.env.PADDLE_STARTER_MONTHLY_PRICE_ID ?? '', team: process.env.PADDLE_TEAM_MONTHLY_PRICE_ID ?? '' };
  const validUrl = (() => { try { const u = new URL(appUrl); return !u.username && !u.password && (u.protocol === 'https:' || (environment === 'sandbox' && u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname))); } catch { return false; } })();
  return { environment, token, apiKey, secret, appUrl, prices, mode: environment === 'sandbox' ? 'test' as const : 'live' as const,
    binding: `paddle:${environment}`, ready: validUrl && Boolean(apiKey && secret && token) && token.startsWith(environment === 'sandbox' ? 'test_' : 'live_') && Object.values(prices).every(p => /^pri_[a-z0-9]+$/.test(p)) };
}
export function publicPaddleConfiguration() {
  const c = paddleConfiguration();
  return { environment: c.environment as 'sandbox' | 'production', token: c.token, prices: c.prices, ready: c.ready };
}
