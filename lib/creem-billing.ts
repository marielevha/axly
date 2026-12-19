import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { creemConfiguration } from './creem-config';
import { getIdentityPool } from './db';
import { ensureWorkspaces, WorkspaceError, plans, auditQuery } from './workspaces';
import { identityTransaction, type IdentityQuery, type IdentityResult } from './identity-transaction';
import type { WorkspaceSummary } from './workspace-types';
import { logger } from './logger';
import { translate, type MessageKey } from './translations';
import { mcpLanguage } from './mcp-localization';

export class CreemError extends WorkspaceError {
  constructor(readonly reason: string, status = 409) { super(`billing.creem.${reason}`, status); }
}
export class CreemHttpError extends CreemError {
  constructor(readonly upstreamStatus: number) { super('unavailable', 502); }
}
export async function creemRequest(path: string, body?: unknown): Promise<Record<string, any>> {
  const c = creemConfiguration();
  if (!c.apiKey) throw new CreemError('configuration', 503);
  const response = await fetch(`${c.baseUrl}/${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { 'x-api-key': c.apiKey, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(12000), cache: 'no-store', redirect: 'error' });
  // Never log upstream bodies: they can contain customer data or authentication details.
  if (!response.ok) throw new CreemHttpError(response.status);
  return response.json();
}
export const creemId = (value: any): string => typeof value === 'string' ? value : value?.id ?? '';
export function assertCreemMode(object: Record<string, any>) {
  const c = creemConfiguration();
  if (!(c.environment === 'test' ? ['test','sandbox'].includes(object?.mode) : object?.mode === 'prod')) throw new CreemError('binding');
}
export function creemHostedUrl(raw: unknown, portal = false): string {
  try {
    const u = new URL(String(raw)), c = creemConfiguration();
    if (u.protocol !== 'https:' || u.username || u.password || !['creem.io','www.creem.io'].includes(u.hostname) || (portal ? !/^\/(?:test\/)?(?:portal|my-orders)(?:\/|$)/.test(u.pathname) : c.environment === 'test' ? !u.pathname.startsWith('/test/checkout/') : !u.pathname.startsWith('/checkout/'))) throw Error();
    return u.toString();
  } catch { throw new CreemError('url', 502); }
}
function assertBinding(row: Record<string, any>) {
  if (!row || (row.provider_mode && row.provider_mode !== creemConfiguration().binding) || (row.provider_customer_id && !String(row.provider_customer_id).startsWith('cust_'))) throw new CreemError('binding');
}
function* ownerGuard(id: string, userId: string): Generator<IdentityQuery, void, IdentityResult> {
  const m = (yield { sql: "SELECT m.role FROM organization_memberships m JOIN organizations o ON o.id=m.organization_id LEFT JOIN internal_user_state s ON s.user_id=m.user_id WHERE m.organization_id=$1 AND m.user_id=$2 AND m.status='active' AND o.status='active' AND COALESCE(s.status,'active')='active'", params: [id, userId] }).rows[0];
  if (m?.role !== 'owner') throw new CreemError('owner', 403);
}
export async function validateCreemProduct(planKey: string) {
  const c = creemConfiguration(), productId = c.products[planKey as keyof typeof c.products];
  const offer = (await plans()).find(p => p.key === planKey);
  if (!offer || !/^prod_[A-Za-z0-9]+$/.test(productId ?? '')) throw new CreemError('plan', 400);
  const product = await creemRequest(`products/${encodeURIComponent(productId)}`);
  assertCreemMode(product);
  if (product.id !== productId || product.status !== 'active' || product.billing_type !== 'recurring' || product.billing_period !== 'every-month' || product.price !== offer.monthly_amount || product.currency !== offer.currency || (product.recurring_interval && (product.recurring_interval !== 'month' || product.recurring_interval_count !== 1)) || product.pay_what_you_want || product.usage_prices?.length) throw new CreemError('price');
  return product;
}
function assertCheckout(checkout: Record<string, any>, intent: Record<string, any>) {
  assertCreemMode(checkout);
  if (!/^(ch|chk)_[A-Za-z0-9]+$/.test(checkout.id ?? '') || (intent.checkout_id && checkout.id !== intent.checkout_id) || checkout.request_id !== intent.id || creemId(checkout.product) !== intent.product_id || checkout.units !== 1 || checkout.custom_price != null || checkout.metadata?.axly_intent_id !== intent.id || checkout.metadata?.organization_id !== intent.organization_id || checkout.metadata?.axly_environment !== intent.environment) throw new CreemError('binding');
}
async function checkoutById(id: string) { return creemRequest(`checkouts?checkout_id=${encodeURIComponent(id)}`); }

export async function openCreemBilling(req: Request, workspace: WorkspaceSummary, user: { id: string; email: string; name?: string }, body: Record<string, unknown>) {
  try { return { ...await open(req, workspace, user, body), provider:'creem' as const }; }
  catch (error) {
    if (error instanceof CreemError && error.status >= 500) logger.warn('billing.creem_request_failed',{organizationId:workspace.id,reason:error.reason,...(error instanceof CreemHttpError ? {upstreamStatus:error.upstreamStatus} : {})});
    if (error instanceof CreemError) throw new WorkspaceError(translate(mcpLanguage(req), error.message as MessageKey), error.status);
    if (error instanceof Error && ['TimeoutError','AbortError','TypeError'].includes(error.name)) throw new WorkspaceError(translate(mcpLanguage(req),'billing.creem.unavailable'),502);
    throw error;
  }
}
async function open(_req: Request, workspace: WorkspaceSummary, user: { id: string; email: string; name?: string }, body: Record<string, unknown>): Promise<{ url?: string; pending?: boolean }> {
  await ensureWorkspaces(); const c = creemConfiguration(), pool = getIdentityPool();
  await identityTransaction(ownerGuard(workspace.id, user.id));
  if (!c.ready) throw new CreemError('configuration',503);
  const sub = (await pool.query('SELECT * FROM subscriptions WHERE organization_id=$1',[workspace.id])).rows[0];
  assertBinding(sub);
  if (body.action === 'change-plan') {
    if (body.confirm !== true || body.currentPlan !== sub.plan_key || !sub.provider_subscription_id || !['active','trialing'].includes(sub.status) || sub.cancel_at_period_end) throw new CreemError('change');
    const product = await validateCreemProduct(String(body.plan));
    if (body.plan === sub.plan_key) throw new CreemError('change');
    const remote = await creemRequest(`subscriptions?subscription_id=${encodeURIComponent(sub.provider_subscription_id)}`); assertCreemMode(remote);
    if (remote.id !== sub.provider_subscription_id || creemId(remote.customer) !== sub.provider_customer_id || !['active','trialing'].includes(remote.status) || creemId(remote.product) === product.id) throw new CreemError('confirming');
    const id = randomUUID(), at = new Date().toISOString();
    function* reserveChange(): Generator<IdentityQuery, void, IdentityResult> {
      yield* ownerGuard(workspace.id,user.id);
      const current = (yield {sql:'SELECT * FROM subscriptions WHERE organization_id=$1',params:[workspace.id]}).rows[0];assertBinding(current);
      if (current.provider_subscription_id !== sub.provider_subscription_id || current.plan_key !== body.currentPlan) throw new CreemError('change');
      if ((yield {sql:"SELECT id FROM creem_plan_changes WHERE organization_id=$1 AND environment=$2 AND status='pending'",params:[workspace.id,c.environment]}).rows.length) throw new CreemError('reconciling');
      yield {sql:'INSERT INTO creem_plan_changes(id,organization_id,environment,subscription_id,product_id,created_at,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$6)',params:[id,workspace.id,c.environment,sub.provider_subscription_id,product.id,at]};
      yield auditQuery(workspace.id,user.email,'billing.creem_plan_change_requested',String(body.plan));
    }
    await identityTransaction(reserveChange());
    try { await creemRequest(`subscriptions/${encodeURIComponent(sub.provider_subscription_id)}/upgrade`,{product_id:product.id,update_behavior:'proration-charge-immediately'}); }
    catch (error) {
      if (error instanceof CreemHttpError && [400,401,403,404,422].includes(error.upstreamStatus)) await pool.query("UPDATE creem_plan_changes SET status='failed',updated_at=$1 WHERE id=$2",[new Date().toISOString(),id]);
      throw error;
    }
    // As with checkout, only signed provider events change local entitlements.
    return {pending:true};
  }
  if (body.action === 'portal') {
    if (!sub.provider_customer_id) throw new CreemError('noCustomer');
    // A portal can expose all purchases for that customer, not only the deep-linked subscription.
    const other = await pool.query("SELECT s.organization_id FROM subscriptions s WHERE s.provider_customer_id=$1 AND s.provider_mode=$2 AND NOT EXISTS (SELECT 1 FROM organization_memberships m WHERE m.organization_id=s.organization_id AND m.user_id=$3 AND m.status='active' AND m.role='owner') LIMIT 1",[sub.provider_customer_id,c.binding,user.id]);
    if (other.rows.length) throw new CreemError('sharedCustomer',403);
    const session = await creemRequest('customers/billing',{customer_id:sub.provider_customer_id,...(sub.provider_subscription_id ? {subscription_id:sub.provider_subscription_id} : {})});
    return {url:creemHostedUrl(session.customer_portal_link,true)};
  }
  // Creem has no checkout-expiration API. Never erase a payable link locally.
  if (body.action === 'cancel-checkout') throw new CreemError('pending');
  if (body.action !== 'checkout' || (body.interval !== undefined && body.interval !== 'month')) throw new CreemError('plan',400);
  const plan = String(body.plan), product = await validateCreemProduct(plan);
  let intent: Record<string, any> = {};
  function* reserve(): Generator<IdentityQuery, void, IdentityResult> {
    yield* ownerGuard(workspace.id,user.id);
    const current = (yield {sql:'SELECT * FROM subscriptions WHERE organization_id=$1',params:[workspace.id]}).rows[0];
    assertBinding(current);
    if (current.provider_subscription_id && !['canceled','incomplete_expired'].includes(String(current.status))) throw new CreemError('existing');
    const pending = (yield {sql:"SELECT * FROM creem_checkout_intents WHERE organization_id=$1 AND environment=$2 AND status IN ('creating','pending')",params:[workspace.id,c.environment]}).rows[0];
    if (pending) {
      if (pending.product_id !== product.id) throw new CreemError('pending');
      if (!pending.checkout_id) throw new CreemError('reconciling');
      intent = pending; return;
    }
    const id = randomUUID(), at = new Date().toISOString();
    // The binding is reserved before the external call, preventing two providers from charging one workspace.
    if (current.provider_subscription_id) {
      yield {sql:'INSERT INTO billing_retired_subscriptions(provider_mode,subscription_id,organization_id,retired_at) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING',params:[c.binding,current.provider_subscription_id,workspace.id,at]};
      yield {sql:"UPDATE subscriptions SET provider_subscription_id=NULL,status='configuration_pending',provider_event_created=0,cancel_at_period_end=0 WHERE organization_id=$1",params:[workspace.id]};
    }
    yield {sql:'UPDATE subscriptions SET provider_mode=$1 WHERE organization_id=$2',params:[c.binding,workspace.id]};
    yield {sql:"INSERT INTO creem_checkout_intents(id,organization_id,environment,plan_key,product_id,created_at,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$6)",params:[id,workspace.id,c.environment,plan,product.id,at]};
    intent = {id,organization_id:workspace.id,environment:c.environment,product_id:product.id};
  }
  await identityTransaction(reserve());
  if (intent.checkout_id) {
    const checkout = await checkoutById(intent.checkout_id); assertCheckout(checkout,intent);
    if (checkout.status === 'completed') throw new CreemError('confirming');
    if (checkout.status === 'expired') {
      await pool.query("UPDATE creem_checkout_intents SET status='expired',updated_at=$1 WHERE id=$2 AND status='pending'",[new Date().toISOString(),intent.id]);
      throw new CreemError('expired');
    }
    if (checkout.status !== 'pending') throw new CreemError('confirming');
    // Retrieval can omit checkout_url even for a pending session. The original
    // URL was saved at creation; only reuse it after all binding checks above.
    return {url:creemHostedUrl(checkout.checkout_url ?? intent.checkout_url)};
  }
  const returnUrl = new URL(`/w/${workspace.slug}/billing`,c.appUrl); returnUrl.searchParams.set('checkout','complete');
  // Use the signed-in account name, never customer details supplied by the browser.
  const name = user.name?.trim();
  const customer = { ...(sub.provider_customer_id ? {id:sub.provider_customer_id} : {email:user.email}), ...(name ? {name} : {}) };
  try {
    const checkout = await creemRequest('checkouts',{request_id:intent.id,product_id:product.id,units:1,
      customer,success_url:returnUrl.toString(),
      metadata:{axly_intent_id:intent.id,organization_id:workspace.id,axly_environment:c.environment}});
    assertCheckout(checkout,intent); const url = creemHostedUrl(checkout.checkout_url);
    await pool.query("UPDATE creem_checkout_intents SET checkout_id=$1,checkout_url=$2,status='pending',updated_at=$3 WHERE id=$4 AND status='creating'",[checkout.id,url,new Date().toISOString(),intent.id]);
    const audit = auditQuery(workspace.id,user.email,'billing.creem_checkout_requested',plan); await pool.query(audit.sql,audit.params);
    return {url};
  } catch (error) {
    // An ambiguous network failure stays reserved; request_id is a correlation key, not assumed idempotency.
    if (error instanceof CreemHttpError && [400,401,403,404,422].includes(error.upstreamStatus)) await pool.query("UPDATE creem_checkout_intents SET status='failed',updated_at=$1 WHERE id=$2 AND checkout_id IS NULL",[new Date().toISOString(),intent.id]);
    throw error;
  }
}

export function verifyCreemSignature(body: Buffer, signature: string | null, secret: string): boolean {
  if (!secret || !signature || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  return timingSafeEqual(createHmac('sha256',secret).update(body).digest(),Buffer.from(signature,'hex'));
}
const EVENTS = new Set(['checkout.completed','subscription.active','subscription.paid','subscription.canceled','subscription.scheduled_cancel','subscription.past_due','subscription.unpaid','subscription.expired','subscription.trialing','subscription.paused','subscription.update','refund.created','dispute.created']);
export function minimalCreemEvent(raw: Record<string, any>) {
  if (!/^evt_[A-Za-z0-9]+$/.test(raw?.id ?? '') || !Number.isSafeInteger(raw.created_at) || raw.created_at <= 0 || typeof raw.eventType !== 'string' || !raw.object?.id) throw new CreemError('event',400);
  if (!EVENTS.has(raw.eventType)) return null;
  const ref = raw.object;
  // No card details, emails, names, addresses or arbitrary metadata in the durable inbox.
  return {id:raw.id,eventType:raw.eventType,created_at:raw.created_at,object:{id:ref.id,subscription:creemId(ref.subscription),transaction:creemId(ref.transaction)}};
}
function validDate(value: any): string | null { return typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null; }

export async function consumeCreemEvent(event: Record<string, any>) {
  await ensureWorkspaces(); const c = creemConfiguration(), pool = getIdentityPool();
  if (!minimalCreemEvent(event)) return;
  if ((await pool.query('SELECT id FROM creem_events WHERE environment=$1 AND id=$2',[c.environment,event.id])).rows.length) return;
  let checkout: Record<string, any> | undefined, subscriptionId = '';
  if (event.eventType === 'checkout.completed') {
    checkout = await checkoutById(event.object.id); assertCreemMode(checkout);
    subscriptionId = creemId(checkout.subscription);
  } else if (event.eventType.startsWith('subscription.')) subscriptionId = event.object.id;
  else {
    // Reconcile the subscription from the affected transaction; never trust an email or caller-supplied organization.
    const tid = event.object.transaction;
    if (tid) { const txn = await creemRequest(`transactions?transaction_id=${encodeURIComponent(tid)}`); assertCreemMode(txn); subscriptionId = creemId(txn.subscription); }
    subscriptionId ||= event.object.subscription ?? '';
  }
  if (!/^sub_[A-Za-z0-9]+$/.test(subscriptionId)) return;
  if ((await pool.query('SELECT subscription_id FROM billing_retired_subscriptions WHERE provider_mode=$1 AND subscription_id=$2',[c.binding,subscriptionId])).rows.length) return;
  // Capture the local version before fetching remote state. A concurrent update forces a fresh retry.
  let local = (await pool.query('SELECT * FROM subscriptions WHERE provider_mode=$1 AND provider_subscription_id=$2',[c.binding,subscriptionId])).rows[0];
  const subscription = await creemRequest(`subscriptions?subscription_id=${encodeURIComponent(subscriptionId)}`); assertCreemMode(subscription);
  if (subscription.id !== subscriptionId) throw new CreemError('binding');
  const metadata = checkout?.metadata ?? subscription.metadata;
  let intent: Record<string, any> | undefined;
  if (!local) {
    if (!metadata?.axly_intent_id || metadata.axly_environment !== c.environment) return;
    intent = (await pool.query('SELECT * FROM creem_checkout_intents WHERE id=$1 AND environment=$2',[metadata.axly_intent_id,c.environment])).rows[0];
    if (!intent || metadata.organization_id !== intent.organization_id) throw new CreemError('binding');
    local = (await pool.query('SELECT * FROM subscriptions WHERE organization_id=$1',[intent.organization_id])).rows[0];
    if (!local) throw new CreemError('binding');
    if (!checkout) {
      if (!intent.checkout_id) throw new CreemError('reconciling',503);
      checkout = await checkoutById(intent.checkout_id);
    }
    assertCheckout(checkout,intent);
    if (checkout.status !== 'completed' || creemId(checkout.subscription) !== subscriptionId || creemId(checkout.customer) !== creemId(subscription.customer) || (checkout.order?.status !== 'paid' && subscription.status !== 'trialing')) throw new CreemError('confirming',503);
    // An earlier canceled link must never bind a second concurrent subscription to this organization.
    if (local.provider_subscription_id && local.provider_subscription_id !== subscriptionId) throw new CreemError('binding');
  }
  assertBinding(local);
  if (local.provider_customer_id && local.provider_customer_id !== creemId(subscription.customer)) throw new CreemError('binding');
  if (!/^cust_[A-Za-z0-9]+$/.test(creemId(subscription.customer))) throw new CreemError('binding');
  const offerKey = Object.entries(c.products).find(([,id])=>id===creemId(subscription.product))?.[0];
  if (!offerKey) throw new CreemError('price');
  await validateCreemProduct(offerKey);
  if (subscription.items?.length !== 1 || subscription.items[0].units !== 1 || subscription.items[0].product_id !== creemId(subscription.product)) throw new CreemError('price');
  let status = String(subscription.status);
  const scheduled = status === 'scheduled_cancel';
  if (scheduled) status = 'active';
  if (status === 'expired') status = 'canceled';
  if (!['active','trialing','past_due','paused','canceled','unpaid'].includes(status)) throw new CreemError('event');
  const periodEnd = validDate(subscription.current_period_end_date);
  // A scheduled cancellation keeps access only through its verified billing period.
  if (['active','trialing'].includes(status) && (!periodEnd || Date.parse(periodEnd) <= Date.now())) status = 'unpaid';
  if (status === 'active') {
    const tid = subscription.last_transaction_id;
    if (!tid) throw new CreemError('confirming',503);
    const txn = await creemRequest(`transactions?transaction_id=${encodeURIComponent(tid)}`); assertCreemMode(txn);
    if (creemId(txn.subscription) !== subscriptionId || creemId(txn.customer) !== creemId(subscription.customer)) throw new CreemError('binding');
    // Full refund/chargeback of the current payment removes paid access; partial or historic refunds do not.
    if (!['paid','partialRefund'].includes(txn.status) || (Number(txn.amount_paid)>0 && Number(txn.refunded_amount)>=Number(txn.amount_paid))) status = 'unpaid';
  }
  const occurred = event.created_at, at = new Date().toISOString();
  const version = local.updated_at, eventVersion = local.provider_event_created, organizationId = local.organization_id;
  function* save(): Generator<IdentityQuery, void, IdentityResult> {
    if ((yield {sql:'SELECT id FROM creem_events WHERE environment=$1 AND id=$2',params:[c.environment,event.id]}).rows.length) return;
    const current = (yield {sql:'SELECT * FROM subscriptions WHERE organization_id=$1',params:[organizationId]}).rows[0];
    assertBinding(current);
    if (current.updated_at !== version || current.provider_event_created !== eventVersion) throw new CreemError('reconciling',503);
    if (current.provider_subscription_id && current.provider_subscription_id !== subscriptionId) throw new CreemError('binding');
    yield {sql:'INSERT INTO creem_events(id,environment,event_type,occurred_at,processed_at) VALUES ($1,$2,$3,$4,$5)',params:[event.id,c.environment,event.eventType,occurred,at]};
    if (Number(current.provider_event_created ?? 0)>occurred) return;
    yield {sql:'UPDATE subscriptions SET plan_key=$1,status=$2,billing_interval=$3,provider_customer_id=$4,provider_subscription_id=$5,current_period_end=$6,trial_end=$7,provider_mode=$8,cancel_at_period_end=$9,provider_event_created=$10,updated_at=$11 WHERE organization_id=$12',params:[offerKey,status,'month',creemId(subscription.customer),subscriptionId,periodEnd,status==='trialing' ? periodEnd : null,c.binding,scheduled ? 1 : 0,occurred,at,organizationId]};
    if (intent) yield {sql:"UPDATE creem_checkout_intents SET checkout_id=$1,status='confirmed',updated_at=$2 WHERE id=$3",params:[checkout!.id,at,intent.id]};
    yield {sql:"UPDATE creem_plan_changes SET status='confirmed',updated_at=$1 WHERE organization_id=$2 AND environment=$3 AND subscription_id=$4 AND product_id=$5 AND status='pending'",params:[at,organizationId,c.environment,subscriptionId,creemId(subscription.product)]};
    yield auditQuery(organizationId,'creem','billing.creem_subscription_synced',`${offerKey}/${status}/${c.environment}`);
  }
  await identityTransaction(save());
}

/** Called after verified deliveries and by the existing deployment-managed worker. */
export async function processCreemInbox(limit = 5) {
  await ensureWorkspaces(); const c = creemConfiguration(), pool = getIdentityPool(), now = new Date().toISOString();
  const rows = (await pool.query("SELECT * FROM creem_webhook_inbox WHERE environment=$1 AND status='pending' AND next_attempt_at<=$2 ORDER BY next_attempt_at LIMIT $3",[c.environment,now,limit])).rows;
  for (const row of rows) {
    try {
      await consumeCreemEvent(JSON.parse(row.payload));
      await pool.query("UPDATE creem_webhook_inbox SET status='processed',payload='{}',updated_at=$1 WHERE environment=$2 AND id=$3",[new Date().toISOString(),c.environment,row.id]);
    } catch {
      const attempts = Number(row.attempts)+1, next = new Date(Date.now()+Math.min(3600000,5000*2**Math.min(attempts,10))).toISOString();
      logger.warn('billing.creem_event_retry',{eventId:row.id,attempt:attempts});
      await pool.query('UPDATE creem_webhook_inbox SET attempts=attempts+1,next_attempt_at=$1,updated_at=$2 WHERE environment=$3 AND id=$4 AND status=$5',[next,new Date().toISOString(),c.environment,row.id,'pending']);
    }
  }
  return rows.length;
}
