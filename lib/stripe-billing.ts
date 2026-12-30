import { translate } from '@/lib/translations';
import { logger } from '@/lib/logger';
import { WorkspaceError } from '@/lib/workspaces';
import type { WorkspacePlan } from '@/lib/workspace-types';

export const STRIPE_BILLING_API_VERSION = '2026-11-18.endive';
export type StripeBillingMode = 'test' | 'live';

export function stripeBillingConfiguration() {
  const requestedMode = process.env.STRIPE_BILLING_MODE ?? 'test';
  const mode: StripeBillingMode = requestedMode === 'live' ? 'live' : 'test';
  const key = process.env.STRIPE_SECRET_KEY ?? '';
  const keyMode = key.match(/^(?:sk|rk)_(test|live)_[A-Za-z0-9]+$/)?.[1];
  const issues: string[] = [];
  if (!['test', 'live'].includes(requestedMode)) issues.push('STRIPE_BILLING_MODE doit être test ou live.');
  if (!keyMode) issues.push('Configurer une clé secrète Stripe côté serveur.');
  else if (keyMode !== mode) issues.push('Le mode de la clé Stripe ne correspond pas au mode de facturation.');
  if (!/^whsec_\S+$/.test(process.env.STRIPE_WEBHOOK_SECRET ?? '')) issues.push('Configurer le secret de signature du webhook Stripe.');
  let appUrl: string | null = null;
  try {
    const url = new URL(process.env.NEXT_PUBLIC_APP_URL ?? '');
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.username || url.password || url.search || url.hash || (url.protocol !== 'https:' && !(mode === 'test' && local && url.protocol === 'http:'))) throw new Error();
    appUrl = url.origin;
  } catch { issues.push('Configurer NEXT_PUBLIC_APP_URL en HTTPS (HTTP localhost autorisé en mode test).'); }
  return { mode, ready: issues.length === 0, issues, appUrl, keyValid: Boolean(keyMode && keyMode === mode && ['test', 'live'].includes(requestedMode)) };
}

/** Private server client. No secret or raw provider error is returned to a browser. */
export async function stripeBillingRequest(path: string, body?: URLSearchParams, idempotency?: string): Promise<Record<string, any>> {
  const configuration = stripeBillingConfiguration();
  if (!configuration.keyValid) throw new WorkspaceError(translate('fr', "server.messages.the.stripe.key.and.environment.must.be.configured.on.the.server"), 503, "server.messages.the.stripe.key.and.environment.must.be.configured.on.the.server");
  if (!/^[a-z_]+\//i.test(path) || path.includes('://') || path.includes('..')) throw new WorkspaceError(translate('fr', "server.messages.invalid.stripe.resource"), 400, "server.messages.invalid.stripe.resource");
  let response: Response;
  try {
    response = await fetch(`https://api.stripe.com/v1/${path}`, {
      method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, 'Stripe-Version': STRIPE_BILLING_API_VERSION, ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}), ...(idempotency ? { 'Idempotency-Key': idempotency } : {}) },
      body, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000),
    });
  } catch (error) { logger.error('stripe.unreachable', { resource: path.split('/')[0], error }); throw new WorkspaceError(translate('fr', "server.messages.stripe.is.temporarily.unreachable.you.can.retry.without.creating.a.second.payment"), 502, "server.messages.stripe.is.temporarily.unreachable.you.can.retry.without.creating.a.second.payment"); }
  if (!response.ok) {
    if ([401, 403].includes(response.status)) throw new WorkspaceError(translate('fr', "server.messages.check.the.stripe.key.and.its.permissions.on.the.server"), 503, "server.messages.check.the.stripe.key.and.its.permissions.on.the.server");
    if (response.status === 404) throw new WorkspaceError(translate('fr', "server.messages.this.stripe.resource.was.not.found.in.the.configured.environment"), 409, "server.messages.this.stripe.resource.was.not.found.in.the.configured.environment");
    if (response.status === 409) throw new WorkspaceError(translate('fr', "server.messages.an.identical.payment.request.is.already.in.progress.please.retry.shortly"), 409, "server.messages.an.identical.payment.request.is.already.in.progress.please.retry.shortly");
    throw new WorkspaceError(translate('fr', "server.messages.stripe.could.not.process.this.request.check.the.configuration.or.retry"), 502, "server.messages.stripe.could.not.process.this.request.check.the.configuration.or.retry");
  }
  try { return await response.json(); } catch { throw new WorkspaceError(translate('fr', "server.messages.invalid.stripe.response"), 502, "server.messages.invalid.stripe.response"); }
}

export function assertStripeObjectMode(object: Record<string, any>) {
  if (typeof object.livemode !== 'boolean' || object.livemode !== (stripeBillingConfiguration().mode === 'live')) throw new WorkspaceError(translate('fr', "server.messages.the.stripe.payment.belongs.to.a.different.environment.test.live"), 409, "server.messages.the.stripe.payment.belongs.to.a.different.environment.test.live");
}

export async function validateStripePlanPrice(plan: WorkspacePlan, interval: 'month' | 'year') {
  const id = interval === 'month' ? plan.monthly_price_id : plan.yearly_price_id;
  if (!id || !/^price_[A-Za-z0-9]+$/.test(id)) throw new WorkspaceError(translate('fr', "server.messages.the.stripe.price.for.this.plan.is.not.configured.yet"), 503, "server.messages.the.stripe.price.for.this.plan.is.not.configured.yet");
  const price = await stripeBillingRequest(`prices/${encodeURIComponent(id)}`);
  assertStripeObjectMode(price);
  if (!price.active || price.type !== 'recurring' || price.recurring?.interval !== interval || price.recurring?.interval_count !== 1 || price.recurring?.usage_type !== 'licensed' || price.billing_scheme !== 'per_unit' || price.transform_quantity || String(price.currency).toUpperCase() !== plan.currency || !Number.isSafeInteger(price.unit_amount) || price.unit_amount < 1 || (interval === 'month' && price.unit_amount !== plan.monthly_amount)) throw new WorkspaceError(translate('fr', "server.messages.the.stripe.price.must.match.the.plan.s.price.currency.and.billing.interval.with.a.fixed.quantity.per"), 409, "server.messages.the.stripe.price.must.match.the.plan.s.price.currency.and.billing.interval.with.a.fixed.quantity.per");
  return price;
}

export function stripeHostedUrl(value: unknown, portal = false): string {
  if (typeof value !== 'string') throw new WorkspaceError(translate('fr', "server.messages.invalid.stripe.checkout.url"), 502, "server.messages.invalid.stripe.checkout.url");
  try { const url = new URL(value); if (url.protocol !== 'https:' || url.hostname !== (portal ? 'billing.stripe.com' : 'checkout.stripe.com')) throw new Error(); }
  catch { throw new WorkspaceError(translate('fr', "server.messages.invalid.stripe.checkout.url"), 502, "server.messages.invalid.stripe.checkout.url"); }
  return value;
}
