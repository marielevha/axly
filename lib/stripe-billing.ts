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
  if (!configuration.keyValid) throw new WorkspaceError('La clé Stripe et son mode doivent être configurés côté serveur.', 503);
  if (!/^[a-z_]+\//i.test(path) || path.includes('://') || path.includes('..')) throw new WorkspaceError('Ressource Stripe invalide.');
  let response: Response;
  try {
    response = await fetch(`https://api.stripe.com/v1/${path}`, {
      method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, 'Stripe-Version': STRIPE_BILLING_API_VERSION, ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}), ...(idempotency ? { 'Idempotency-Key': idempotency } : {}) },
      body, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000),
    });
  } catch (error) { logger.error('stripe.unreachable', { resource: path.split('/')[0], error }); throw new WorkspaceError('Stripe est momentanément injoignable. Vous pouvez réessayer sans créer un second paiement.', 502); }
  if (!response.ok) {
    if ([401, 403].includes(response.status)) throw new WorkspaceError('Vérifiez la clé Stripe et ses autorisations côté serveur.', 503);
    if (response.status === 404) throw new WorkspaceError('Cette ressource Stripe est introuvable dans le mode configuré.', 409);
    if (response.status === 409) throw new WorkspaceError('Une demande de paiement identique est déjà en cours. Réessayez dans un instant.', 409);
    throw new WorkspaceError('Stripe n’a pas pu traiter cette demande. Vérifiez la configuration ou réessayez.', 502);
  }
  try { return await response.json(); } catch { throw new WorkspaceError('Réponse Stripe invalide.', 502); }
}

export function assertStripeObjectMode(object: Record<string, any>) {
  if (typeof object.livemode !== 'boolean' || object.livemode !== (stripeBillingConfiguration().mode === 'live')) throw new WorkspaceError('Le paiement Stripe appartient à un autre mode (test/réel).', 409);
}

export async function validateStripePlanPrice(plan: WorkspacePlan, interval: 'month' | 'year') {
  const id = interval === 'month' ? plan.monthly_price_id : plan.yearly_price_id;
  if (!id || !/^price_[A-Za-z0-9]+$/.test(id)) throw new WorkspaceError('Le tarif Stripe de cette offre n’est pas encore configuré.', 503);
  const price = await stripeBillingRequest(`prices/${encodeURIComponent(id)}`);
  assertStripeObjectMode(price);
  if (!price.active || price.type !== 'recurring' || price.recurring?.interval !== interval || price.recurring?.interval_count !== 1 || price.recurring?.usage_type !== 'licensed' || price.billing_scheme !== 'per_unit' || price.transform_quantity || String(price.currency).toUpperCase() !== plan.currency || !Number.isSafeInteger(price.unit_amount) || price.unit_amount < 1 || (interval === 'month' && price.unit_amount !== plan.monthly_amount)) throw new WorkspaceError('Le tarif Stripe doit correspondre au prix, à la devise et à la périodicité de l’offre, avec une quantité fixe par workspace.', 409);
  return price;
}

export function stripeHostedUrl(value: unknown, portal = false): string {
  if (typeof value !== 'string') throw new WorkspaceError('Lien de paiement Stripe invalide.', 502);
  try { const url = new URL(value); if (url.protocol !== 'https:' || url.hostname !== (portal ? 'billing.stripe.com' : 'checkout.stripe.com')) throw new Error(); }
  catch { throw new WorkspaceError('Lien de paiement Stripe invalide.', 502); }
  return value;
}
