import { translate } from '@/lib/translations';
import { Environment, Paddle } from '@paddle/paddle-node-sdk';
import { randomUUID } from 'node:crypto';
import { paddleConfiguration } from './paddle-config';
import { getIdentityPool } from './db';
import { ensureWorkspaces, WorkspaceError, plans } from './workspaces';
import { identityTransaction, type IdentityQuery, type IdentityResult } from './identity-transaction';
import type { WorkspaceSummary } from './workspace-types';
import { auditQuery } from './workspaces';
import { logger } from './logger';
class PaddleHttpError extends WorkspaceError {
  constructor(readonly upstreamStatus: number) { super(`Paddle request failed (${upstreamStatus}).`,502); }
}

export function paddleClient() { const c = paddleConfiguration(); if (!c.apiKey) throw new WorkspaceError(translate('en', "server.messages.paddle.api.key.is.missing"), 503, "server.messages.paddle.api.key.is.missing"); return new Paddle(c.apiKey, { environment: c.environment === 'sandbox' ? Environment.sandbox : Environment.production }); }
export async function paddleRequest(path: string, body?: unknown, method?: 'PATCH') {
  const c = paddleConfiguration();
  const response = await fetch(`${c.environment === 'sandbox' ? 'https://sandbox-api.paddle.com' : 'https://api.paddle.com'}/${path}`, {
    method: method ?? (body === undefined ? 'GET' : 'POST'), headers: { Authorization: `Bearer ${c.apiKey}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(12000), cache: 'no-store',
  });
  if (!response.ok) throw new PaddleHttpError(response.status);
  return (await response.json()).data;
}
function* ownerGuard(id: string, userId: string): Generator<IdentityQuery, void, IdentityResult> {
  const m = (yield { sql: "SELECT m.role FROM organization_memberships m JOIN organizations o ON o.id=m.organization_id LEFT JOIN internal_user_state s ON s.user_id=m.user_id WHERE m.organization_id=$1 AND m.user_id=$2 AND m.status='active' AND o.status='active' AND COALESCE(s.status,'active')='active'", params: [id, userId] }).rows[0];
  if (m?.role !== 'owner') throw new WorkspaceError(translate('en', "server.messages.only.active.workspace.owners.can.manage.billing"), 403, "server.messages.only.active.workspace.owners.can.manage.billing");
}
function assertBinding(row: Record<string, any>) {
  if ((row.provider_mode && row.provider_mode !== paddleConfiguration().binding) || (row.provider_customer_id && !String(row.provider_customer_id).startsWith('ctm_'))) throw new WorkspaceError(translate('en', "server.messages.this.workspace.belongs.to.a.different.payment.provider.or.environment"), 409, "server.messages.this.workspace.belongs.to.a.different.payment.provider.or.environment");
}
async function assertCustomerAccess(customerId: string, userId: string) {
  // Portal sessions expose the whole customer, not just the requested subscription deep link.
  const inaccessible = await getIdentityPool().query("SELECT s.organization_id FROM subscriptions s WHERE s.provider_customer_id=$1 AND s.provider_mode=$2 AND NOT EXISTS (SELECT 1 FROM organization_memberships m WHERE m.organization_id=s.organization_id AND m.user_id=$3 AND m.status='active' AND m.role='owner') LIMIT 1",[customerId,paddleConfiguration().binding,userId]);
  if (inaccessible.rows.length) throw new WorkspaceError(translate('en', "server.messages.this.billing.account.includes.another.workspace.you.do.not.own.contact.support.to.separate.billing.a"), 403, "server.messages.this.billing.account.includes.another.workspace.you.do.not.own.contact.support.to.separate.billing.a");
}
export async function validatePaddlePrice(plan: string) {
  const c = paddleConfiguration(), priceId = c.prices[plan as keyof typeof c.prices];
  const offer = (await plans()).find(p => p.key === plan);
  if (!offer || !priceId) throw new WorkspaceError(translate('en', "server.messages.unknown.plan"), 400, "server.messages.unknown.plan");
  const price = await paddleRequest(`prices/${encodeURIComponent(priceId)}`);
  if (price.status !== 'active' || price.billing_cycle?.interval !== 'month' || price.billing_cycle?.frequency !== 1 || price.unit_price?.currency_code !== offer.currency || Number(price.unit_price?.amount) !== offer.monthly_amount) throw new WorkspaceError(translate('en', "server.messages.paddle.price.does.not.match.the.configured.monthly.workspace.plan"), 409, "server.messages.paddle.price.does.not.match.the.configured.monthly.workspace.plan");
  return price;
}
export async function openPaddleBilling(_req: Request, workspace: WorkspaceSummary, user: {id: string;email: string}, body: Record<string, unknown>) {
  await ensureWorkspaces(); const c = paddleConfiguration();
  if (!c.ready) throw new WorkspaceError(translate('en', "server.messages.paddle.configuration.is.incomplete"), 503, "server.messages.paddle.configuration.is.incomplete");
  const pool = getIdentityPool();
  await identityTransaction(ownerGuard(workspace.id, user.id));
  const sub = (await pool.query('SELECT * FROM subscriptions WHERE organization_id=$1', [workspace.id])).rows[0];
  if (!sub) throw new WorkspaceError(translate('en', "server.messages.subscription.not.found"), 404, "server.messages.subscription.not.found");
  assertBinding(sub);
  if (body.action === 'portal') {
    if (!sub.provider_customer_id) throw new WorkspaceError(translate('en', "server.messages.subscribe.before.opening.the.customer.portal"), 409, "server.messages.subscribe.before.opening.the.customer.portal");
    await assertCustomerAccess(sub.provider_customer_id,user.id);
    const session = await paddleRequest(`customers/${encodeURIComponent(sub.provider_customer_id)}/portal-sessions`, { ...(sub.provider_subscription_id ? { subscription_ids: [sub.provider_subscription_id] } : {}) });
    const url = new URL(session.urls.general.overview);
    if (url.protocol !== 'https:' || !['customer-portal.paddle.com','sandbox-customer-portal.paddle.com'].includes(url.hostname)) throw new WorkspaceError(translate('en', "server.messages.invalid.paddle.portal.url"), 502, "server.messages.invalid.paddle.portal.url");
    return { url: url.toString() };
  }
  if (body.action === 'cancel-checkout') {
    const pending = (await pool.query("SELECT * FROM paddle_checkout_intents WHERE organization_id=$1 AND environment=$2 AND status='pending' ORDER BY created_at DESC LIMIT 1",[workspace.id,c.environment])).rows[0];
    if (!pending?.transaction_id) throw new WorkspaceError(translate('en', "server.messages.no.pending.checkout.found"), 409, "server.messages.no.pending.checkout.found");
    const txn = await paddleRequest(`transactions/${encodeURIComponent(pending.transaction_id)}`);
    if (txn.custom_data?.axly_intent_id !== pending.id || txn.subscription_id || !['draft','ready','canceled'].includes(txn.status)) throw new WorkspaceError(translate('en', "server.messages.payment.may.already.be.processing.wait.for.confirmation"), 409, "server.messages.payment.may.already.be.processing.wait.for.confirmation");
    if (txn.status !== 'canceled') await paddleRequest(`transactions/${encodeURIComponent(pending.transaction_id)}`,{status:'canceled'},'PATCH');
    await pool.query("UPDATE paddle_checkout_intents SET status='canceled',updated_at=$1 WHERE id=$2",[new Date().toISOString(),pending.id]);
    return {closed:true};
  }
  if (body.action !== 'checkout' || (body.interval !== undefined && body.interval !== 'month')) throw new WorkspaceError(translate('en', "server.messages.only.monthly.subscriptions.are.configured"), 400, "server.messages.only.monthly.subscriptions.are.configured");
  const plan = String(body.plan), price = await validatePaddlePrice(plan);
  let intentId = '', transactionId = '';
  function* reserve(): Generator<IdentityQuery, void, IdentityResult> {
    yield* ownerGuard(workspace.id, user.id);
    const current = (yield { sql: 'SELECT * FROM subscriptions WHERE organization_id=$1', params: [workspace.id] }).rows[0];
    assertBinding(current);
    if (current.provider_subscription_id && current.status !== 'canceled') throw new WorkspaceError(translate('en', "server.messages.manage.your.existing.subscription.in.the.customer.portal"), 409, "server.messages.manage.your.existing.subscription.in.the.customer.portal");
    const pending = (yield { sql: "SELECT * FROM paddle_checkout_intents WHERE organization_id=$1 AND environment=$2 AND status IN ('creating','pending') ORDER BY created_at DESC LIMIT 1", params: [workspace.id, c.environment] }).rows[0];
    if (pending) {
      if (pending.price_id !== price.id) throw new WorkspaceError(translate('en', "server.messages.an.existing.checkout.must.be.completed.or.canceled.in.paddle.before.changing.plans"), 409, "server.messages.an.existing.checkout.must.be.completed.or.canceled.in.paddle.before.changing.plans");
      if (!pending.transaction_id) throw new WorkspaceError(translate('en', "server.messages.a.checkout.request.is.being.reconciled.retry.shortly.do.not.create.another.payment"), 409, "server.messages.a.checkout.request.is.being.reconciled.retry.shortly.do.not.create.another.payment");
      intentId = String(pending.id); transactionId = String(pending.transaction_id); return;
    }
    intentId = randomUUID(); const at = new Date().toISOString();
    if (current.provider_subscription_id) {
      yield {sql:'INSERT INTO billing_retired_subscriptions(provider_mode,subscription_id,organization_id,retired_at) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING',params:[c.binding,current.provider_subscription_id,workspace.id,at]};
      yield {sql:"UPDATE subscriptions SET provider_subscription_id=NULL,status='configuration_pending',provider_event_created=0 WHERE organization_id=$1",params:[workspace.id]};
    }
    yield { sql: 'INSERT INTO paddle_checkout_intents(id,organization_id,environment,plan_key,price_id,status,created_at,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$7)', params: [intentId,workspace.id,c.environment,plan,price.id,'creating',at] };
  }
  await identityTransaction(reserve());
  if (!transactionId) {
    let transactionRequested = false;
    try {
    let customerId = sub.provider_customer_id;
    if (!customerId) {
      const existing = await paddleRequest(`customers?email=${encodeURIComponent(user.email)}`);
      // An unverified account must never take over an existing Paddle customer by email alone.
      if (existing?.[0] && existing[0].custom_data?.axly_user_id !== user.id) throw new WorkspaceError(translate('en', "server.messages.this.email.already.belongs.to.an.unlinked.billing.account.contact.support.to.verify.ownership"), 409, "server.messages.this.email.already.belongs.to.an.unlinked.billing.account.contact.support.to.verify.ownership");
      const customer = existing?.[0] ?? await paddleRequest('customers',{email:user.email,custom_data:{axly_user_id:user.id}});
      customerId = customer.id;
      await assertCustomerAccess(customerId,user.id);
      await pool.query('UPDATE subscriptions SET provider_customer_id=$1,provider_mode=$2 WHERE organization_id=$3',[customerId,c.binding,workspace.id]);
    }
    // A timeout deliberately leaves a reservation: never blindly retry a possibly accepted charge request.
    transactionRequested = true;
    const txn = await paddleRequest('transactions', { items: [{ price_id: price.id, quantity: 1 }], collection_mode: 'automatic',
      customer_id: customerId,
      custom_data: { axly_intent_id: intentId, organization_id: workspace.id, axly_environment: c.environment } });
    transactionId = txn.id;
    await pool.query("UPDATE paddle_checkout_intents SET transaction_id=$1,status='pending',updated_at=$2 WHERE id=$3", [transactionId,new Date().toISOString(),intentId]);
    const audit = auditQuery(workspace.id,user.email,'billing.paddle_checkout_requested',plan);
    await pool.query(audit.sql,audit.params);
    } catch (error) {
      // Definite rejections may be retried. Ambiguous transaction timeouts must stay reserved.
      if (!transactionRequested || (error instanceof PaddleHttpError && [400,401,403,404,409,422].includes(error.upstreamStatus))) {
        await pool.query("UPDATE paddle_checkout_intents SET status='failed',updated_at=$1 WHERE id=$2 AND transaction_id IS NULL",[new Date().toISOString(),intentId]);
      }
      throw error;
    }
  }
  const url = new URL('/paddle-checkout', c.appUrl); url.searchParams.set('_ptxn', transactionId);
  // Return URL is presentation only; the webhook remains the only source of paid access.
  return { url: url.toString() };
}

export async function consumePaddleEvent(event: Record<string, any>) {
  await ensureWorkspaces(); const c = paddleConfiguration(), pool = getIdentityPool();
  if (!/^evt_[a-z0-9]+$/.test(event.event_id ?? '') || !Number.isFinite(Date.parse(event.occurred_at))) throw new WorkspaceError(translate('en', "server.messages.invalid.paddle.event"), 400, "server.messages.invalid.paddle.event");
  if ((await pool.query('SELECT id FROM paddle_events WHERE id=$1', [event.event_id])).rows.length) return;
  const isSubscription = /^subscription\.(created|updated|activated|trialing|canceled|paused|resumed|past_due)$/.test(event.event_type);
  const isTransaction = /^transaction\.(completed|canceled|payment_failed|updated)$/.test(event.event_type);
  if (!isSubscription && !isTransaction) return;
  const object = event.data;
  const transaction = isTransaction ? await paddleRequest(`transactions/${encodeURIComponent(object.id)}`) : null;
  const sid = isSubscription ? object.id : transaction.subscription_id;
  const subscription = sid ? await paddleRequest(`subscriptions/${encodeURIComponent(sid)}`) : null;
  if (sid && (await pool.query('SELECT subscription_id FROM billing_retired_subscriptions WHERE provider_mode=$1 AND subscription_id=$2',[c.binding,sid])).rows.length) return;
  const metadata = subscription?.custom_data ?? transaction?.custom_data;
  if (!metadata?.axly_intent_id || metadata.axly_environment !== c.environment) return;
  const intent = (await pool.query('SELECT * FROM paddle_checkout_intents WHERE id=$1 AND environment=$2', [metadata.axly_intent_id,c.environment])).rows[0];
  if (!intent || intent.organization_id !== metadata.organization_id) throw new WorkspaceError(translate('en', "server.messages.paddle.workspace.binding.mismatch"), 409, "server.messages.paddle.workspace.binding.mismatch");
  if (transaction && !intent.transaction_id) {
    const local = (await pool.query('SELECT provider_customer_id FROM subscriptions WHERE organization_id=$1',[intent.organization_id])).rows[0];
    if (transaction.customer_id !== local?.provider_customer_id || transaction.custom_data?.axly_intent_id !== intent.id || transaction.items?.length !== 1 || transaction.items[0].price?.id !== intent.price_id || transaction.items[0].quantity !== 1) throw new WorkspaceError(translate('en', "server.messages.transaction.reconciliation.binding.mismatch"), 409, "server.messages.transaction.reconciliation.binding.mismatch");
    await pool.query("UPDATE paddle_checkout_intents SET transaction_id=$1,status='pending',updated_at=$2 WHERE id=$3 AND transaction_id IS NULL",[transaction.id,new Date().toISOString(),intent.id]);
    intent.transaction_id = transaction.id;
  }
  if (subscription && !intent.transaction_id) throw new WorkspaceError(translate('en', "server.messages.checkout.transaction.is.awaiting.reconciliation"), 503, "server.messages.checkout.transaction.is.awaiting.reconciliation");
  if (subscription) {
    const original = await paddleRequest(`transactions/${encodeURIComponent(intent.transaction_id)}`);
    if (original.subscription_id !== subscription.id || original.customer_id !== subscription.customer_id || original.custom_data?.axly_intent_id !== intent.id || original.status !== 'completed') throw new WorkspaceError(translate('en', "server.messages.subscription.is.awaiting.its.confirmed.checkout.transaction"), 503, "server.messages.subscription.is.awaiting.its.confirmed.checkout.transaction");
  }
  if (transaction && transaction.custom_data?.axly_intent_id !== intent.id) throw new WorkspaceError(translate('en', "server.messages.paddle.transaction.binding.mismatch"), 409, "server.messages.paddle.transaction.binding.mismatch");
  const items = (subscription ?? transaction).items;
  const offerKey = Object.entries(c.prices).find(([,id]) => id === items?.[0]?.price?.id)?.[0];
  if (items?.length !== 1 || items[0].quantity !== 1 || !offerKey) throw new WorkspaceError(translate('en', "server.messages.unexpected.subscription.price.or.quantity"), 409, "server.messages.unexpected.subscription.price.or.quantity");
  await validatePaddlePrice(offerKey);
  const at = new Date().toISOString(), occurred = Date.parse(event.occurred_at);
  function* save(): Generator<IdentityQuery, void, IdentityResult> {
    if ((yield { sql: 'SELECT id FROM paddle_events WHERE id=$1', params: [event.event_id] }).rows.length) return;
    const local = (yield {sql:'SELECT * FROM subscriptions WHERE organization_id=$1',params:[intent.organization_id]}).rows[0];
    if (!local) throw new WorkspaceError(translate('en', "server.messages.workspace.subscription.not.found"), 409, "server.messages.workspace.subscription.not.found");
    assertBinding(local);
    yield {sql:'INSERT INTO paddle_events(id,environment,event_type,occurred_at,processed_at) VALUES ($1,$2,$3,$4,$5)',params:[event.event_id,c.environment,event.event_type,event.occurred_at,at]};
    if (Number(local.provider_event_created ?? 0) > occurred) return;
    if (!subscription) {
      if (transaction?.status === 'canceled') yield {sql:"UPDATE paddle_checkout_intents SET status='canceled',updated_at=$1 WHERE id=$2",params:[at,intent.id]};
      return;
    }
    if (local.provider_subscription_id && local.provider_subscription_id !== sid) return;
    if (local.provider_customer_id && local.provider_customer_id !== subscription.customer_id) throw new WorkspaceError(translate('en', "server.messages.paddle.customer.mismatch"), 409, "server.messages.paddle.customer.mismatch");
    if (!local.provider_subscription_id) {
      if (!intent.transaction_id) throw new WorkspaceError(translate('en', "server.messages.checkout.transaction.is.awaiting.reconciliation"), 503, "server.messages.checkout.transaction.is.awaiting.reconciliation");
      const pending = (yield {sql:'SELECT transaction_id FROM paddle_checkout_intents WHERE id=$1',params:[intent.id]}).rows[0];
      if (!pending) throw new WorkspaceError(translate('en', "server.messages.checkout.not.found"), 409, "server.messages.checkout.not.found");
    }
    const status = subscription.status;
    if (!['active','trialing','past_due','paused','canceled'].includes(status)) throw new WorkspaceError(translate('en', "server.messages.unknown.paddle.subscription.status"), 409, "server.messages.unknown.paddle.subscription.status");
    yield {sql:'UPDATE subscriptions SET plan_key=$1,status=$2,billing_interval=$3,provider_customer_id=$4,provider_subscription_id=$5,current_period_end=$6,trial_end=$7,provider_mode=$8,cancel_at_period_end=$9,provider_event_created=$10,updated_at=$11 WHERE organization_id=$12',params:[offerKey,status,'month',subscription.customer_id,sid,subscription.current_billing_period?.ends_at ?? null,subscription.status === 'trialing' ? subscription.next_billed_at : null,c.binding,subscription.scheduled_change?.action === 'cancel' ? 1 : 0,occurred,at,intent.organization_id]};
    yield {sql:"UPDATE paddle_checkout_intents SET status='confirmed',updated_at=$1 WHERE id=$2",params:[at,intent.id]};
    yield auditQuery(intent.organization_id,'paddle','billing.paddle_subscription_synced',`${offerKey}/${status}/${c.environment}`);
  }
  await identityTransaction(save());
}

/** Durable inbox: retries are independent of the browser and webhook delivery order. */
export async function processPaddleInbox(limit = 20) {
  await ensureWorkspaces(); const c = paddleConfiguration(), pool = getIdentityPool();
  const pending = await pool.query("SELECT * FROM paddle_webhook_inbox WHERE environment=$1 AND status='pending' ORDER BY updated_at LIMIT $2",[c.environment,limit]);
  for (const row of pending.rows) {
    try { await consumePaddleEvent(JSON.parse(row.payload)); await pool.query("UPDATE paddle_webhook_inbox SET status='processed',updated_at=$1 WHERE id=$2",[new Date().toISOString(),row.id]); }
    catch (error) { logger.warn('billing.paddle_event_retry',{eventId:row.id,attempt:Number(row.attempts)+1,error}); await pool.query('UPDATE paddle_webhook_inbox SET attempts=attempts+1,updated_at=$1 WHERE id=$2',[new Date().toISOString(),row.id]); }
  }
  return pending.rows.length;
}
