import { randomUUID, createHmac, timingSafeEqual } from 'node:crypto';
import { getIdentityPool } from '@/lib/db';
import { identityTransaction, type IdentityQuery, type IdentityResult } from '@/lib/identity-transaction';
import { plans, auditQuery, WorkspaceError } from '@/lib/workspaces';
import type { WorkspaceSummary } from '@/lib/workspace-types';

async function stripe(path: string, body?: URLSearchParams, idempotency?: string): Promise<Record<string, any>> {
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret) throw new WorkspaceError('La facturation n’est pas encore configurée.', 503);
  const response = await fetch(`https://api.stripe.com/v1/${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${secret}`, 'Stripe-Version': '2026-10-28.endive', ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}), ...(idempotency ? { 'Idempotency-Key': idempotency } : {}) }, body, signal: AbortSignal.timeout(15000) });
  const result = await response.json();
  if (!response.ok) throw new WorkspaceError('Le prestataire de paiement n’a pas pu traiter cette demande.', 502);
  return result;
}
export async function openBilling(req: Request, workspace: WorkspaceSummary, user: { id: string; email: string }, body: Record<string, unknown>) {
  if (workspace.role !== 'owner') throw new WorkspaceError('La facturation est réservée aux propriétaires.', 403);
  if (!process.env.STRIPE_WEBHOOK_SECRET) throw new WorkspaceError('La confirmation serveur du paiement doit être configurée avant toute souscription.', 503);
  const subscription = (await getIdentityPool().query('SELECT * FROM subscriptions WHERE organization_id=$1', [workspace.id])).rows[0];
  const publicUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!publicUrl) throw new WorkspaceError('L’adresse publique de l’application doit être configurée.', 503);
  const returnUrl = new URL(`/w/${workspace.slug}/billing`, publicUrl).toString();
  if (body.action === 'portal') {
    if (!subscription.provider_customer_id) throw new WorkspaceError('Aucun compte de facturation associé.');
    const result = await stripe('billing_portal/sessions', new URLSearchParams({ customer: subscription.provider_customer_id, return_url: returnUrl }));
    return { url: result.url };
  }
  if (body.action !== 'checkout') throw new WorkspaceError('Action de facturation invalide.');
  if (subscription.provider_subscription_id) throw new WorkspaceError('Modifiez votre abonnement existant depuis le portail de facturation.', 409);
  const plan = (await plans()).find(plan => plan.key === body.plan);
  const interval = body.interval === 'year' ? 'year' : 'month';
  const priceId = interval === 'year' ? plan?.yearly_price_id : plan?.monthly_price_id;
  if (!plan || !priceId) throw new WorkspaceError('Le tarif de cette offre n’est pas encore configuré chez le prestataire.', 503);
  const price = await stripe(`prices/${encodeURIComponent(priceId)}`);
  if (!price.active || price.recurring?.interval !== interval || String(price.currency).toUpperCase() !== plan.currency || (interval === 'month' && price.unit_amount !== plan.monthly_amount)) throw new WorkspaceError('Le tarif du prestataire ne correspond pas à l’offre configurée.', 409);
  const values = new URLSearchParams({ mode: 'subscription', 'line_items[0][price]': priceId, 'line_items[0][quantity]': '1', client_reference_id: workspace.id, 'metadata[organization_id]': workspace.id, 'subscription_data[metadata][organization_id]': workspace.id, success_url: `${returnUrl}?checkout=complete`, cancel_url: returnUrl });
  if (subscription.provider_customer_id) values.set('customer', subscription.provider_customer_id); else values.set('customer_email', user.email);
  if (plan.trial_days) values.set('subscription_data[trial_period_days]', String(plan.trial_days));
  const previous = (await getIdentityPool().query('SELECT * FROM billing_checkout_intents WHERE organization_id=$1', [workspace.id])).rows[0];
  if (previous?.session_id) {
    const session = await stripe(`checkout/sessions/${encodeURIComponent(previous.session_id)}`);
    if (session.status === 'open') {
      if (previous.plan_key !== plan.key || previous.billing_interval !== interval) throw new WorkspaceError('Terminez ou laissez expirer la souscription déjà ouverte.', 409);
      return { url: session.url };
    }
    if (session.status === 'complete') throw new WorkspaceError('Confirmation du paiement en cours. Réessayez dans un instant.', 409);
    await getIdentityPool().query('DELETE FROM billing_checkout_intents WHERE organization_id=$1 AND session_id=$2', [workspace.id, previous.session_id]);
  }
  let key = '';
  const requestedPlan = plan.key;
  function* reserve(): Generator<IdentityQuery, void, IdentityResult> {
    const member = (yield { sql: "SELECT role FROM organization_memberships WHERE organization_id=$1 AND user_id=$2 AND status='active'", params: [workspace.id, user.id] }).rows[0];
    if (member?.role !== 'owner') throw new WorkspaceError('Accès facturation révoqué.', 403);
    const existing = (yield { sql: 'SELECT * FROM billing_checkout_intents WHERE organization_id=$1', params: [workspace.id] }).rows[0];
    if (existing) {
      if (existing.plan_key !== requestedPlan || existing.billing_interval !== interval) throw new WorkspaceError('Une souscription est déjà en cours.', 409);
      // Never create a second payment when the result of an earlier request is uncertain.
      if (Date.now() - new Date(String(existing.created_at)).getTime() > 23 * 3600000) throw new WorkspaceError('Une souscription non confirmée nécessite une vérification auprès du prestataire.', 409);
      key = String(existing.idempotency_key);
    } else {
      key = randomUUID();
      yield { sql: 'INSERT INTO billing_checkout_intents (organization_id,idempotency_key,plan_key,billing_interval,created_at) VALUES ($1,$2,$3,$4,$5)', params: [workspace.id, key, requestedPlan, interval, new Date().toISOString()] };
    }
  }
  await identityTransaction(reserve());
  const checkout = await stripe('checkout/sessions', values, key);
  await getIdentityPool().query('UPDATE billing_checkout_intents SET session_id=$1,url=$2 WHERE organization_id=$3 AND idempotency_key=$4', [checkout.id, checkout.url, workspace.id, key]);
  await getIdentityPool().query(auditQuery(workspace.id, user.email, 'billing.checkout_requested', `${plan.key}/${interval}`).sql, auditQuery(workspace.id, user.email, 'billing.checkout_requested', `${plan.key}/${interval}`).params);
  return { url: checkout.url };
}

export function verifyStripeSignature(body: Buffer, header: string | null, secret: string, now = Date.now()): boolean {
  if (!header || !secret) return false;
  const fields = header.split(',').map(part => part.split('='));
  const timestamp = fields.find(([key]) => key === 't')?.[1];
  if (!timestamp || !/^\d+$/.test(timestamp) || Math.abs(now / 1000 - Number(timestamp)) > 300) return false;
  const expected = createHmac('sha256', secret).update(timestamp + '.').update(body).digest();
  return fields.filter(([key]) => key === 'v1').some(([, signature]) => {
    if (!/^[0-9a-f]{64}$/i.test(signature ?? '')) return false;
    return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
  });
}
export async function consumeStripeEvent(event: Record<string, any>): Promise<void> {
  if (typeof event.id !== 'string' || typeof event.type !== 'string') throw new WorkspaceError('Événement invalide.');
  const pool = getIdentityPool();
  if ((await pool.query('SELECT id FROM billing_events WHERE id=$1', [event.id])).rows.length) return;
  let subscriptionId: string | undefined;
  if (event.type === 'checkout.session.completed') subscriptionId = event.data?.object?.subscription;
  else if (event.type.startsWith('customer.subscription.')) subscriptionId = event.data?.object?.id;
  else return;
  if (typeof subscriptionId !== 'string' || !subscriptionId.startsWith('sub_')) return;
  // Always retrieve current provider state; delayed/out-of-order events cannot restore an old status.
  const subscription = await stripe(`subscriptions/${encodeURIComponent(subscriptionId)}`);
  const organizationId = subscription.metadata?.organization_id;
  if (typeof organizationId !== 'string') throw new WorkspaceError('Organisation de facturation absente.');
  const local = (await pool.query('SELECT * FROM subscriptions WHERE organization_id=$1', [organizationId])).rows[0];
  if (!local || (local.provider_customer_id && local.provider_customer_id !== subscription.customer)) throw new WorkspaceError('Compte de facturation incohérent.', 409);
  const item = subscription.items?.data?.[0];
  const priceId = item?.price?.id;
  const offer = (await plans()).find(plan => plan.monthly_price_id === priceId || plan.yearly_price_id === priceId);
  if (!offer || subscription.items.data.length !== 1 || item.quantity !== 1) throw new WorkspaceError('Offre de facturation inconnue.', 409);
  const confirmedPlanKey = offer.key;
  const status = String(subscription.status);
  const end = item.current_period_end ? new Date(item.current_period_end * 1000).toISOString() : null;
  function* operation(): Generator<IdentityQuery, void, IdentityResult> {
    const duplicate = (yield { sql: 'SELECT id FROM billing_events WHERE id=$1', params: [event.id] }).rows[0];
    if (duplicate) return;
    yield { sql: 'INSERT INTO billing_events (id,received_at) VALUES ($1,$2)', params: [event.id, new Date().toISOString()] };
    const current = (yield { sql: 'SELECT provider_subscription_id,provider_customer_id FROM subscriptions WHERE organization_id=$1', params: [organizationId] }).rows[0];
    if (current.provider_customer_id && current.provider_customer_id !== subscription.customer) throw new WorkspaceError('Compte de facturation incohérent.', 409);
    if (current.provider_subscription_id && current.provider_subscription_id !== subscription.id) return;
    if (!current.provider_subscription_id) {
      const intent = (yield { sql: 'SELECT session_id FROM billing_checkout_intents WHERE organization_id=$1', params: [organizationId] }).rows[0];
      if (event.type !== 'checkout.session.completed' || !intent?.session_id || intent.session_id !== event.data?.object?.id) throw new WorkspaceError('Confirmation de souscription attendue.', 409);
    }
    yield { sql: 'UPDATE subscriptions SET plan_key=$1,status=$2,billing_interval=$3,provider_customer_id=$4,provider_subscription_id=$5,current_period_end=$6,trial_end=$7,updated_at=$8 WHERE organization_id=$9', params: [confirmedPlanKey, status, item.price.recurring.interval, subscription.customer, subscription.id, end, subscription.trial_end ? new Date(subscription.trial_end * 1000).toISOString() : null, new Date().toISOString(), organizationId] };
    yield auditQuery(organizationId, 'billing-provider', 'subscription.confirmed', status);
  }
  await identityTransaction(operation());
}
