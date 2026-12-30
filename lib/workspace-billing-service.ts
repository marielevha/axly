import { translate } from '@/lib/translations';
import { randomUUID } from 'node:crypto';
import { getIdentityPool } from '@/lib/db';
import { identityTransaction, type IdentityQuery, type IdentityResult } from '@/lib/identity-transaction';
import { ensureWorkspaces, plans, auditQuery, WorkspaceError } from '@/lib/workspaces';
import { stripeBillingConfiguration, stripeBillingRequest as stripe, validateStripePlanPrice, assertStripeObjectMode, stripeHostedUrl } from '@/lib/stripe-billing';
import type { WorkspaceSummary } from '@/lib/workspace-types';
import { paddleSelected } from '@/lib/paddle-config';
import { openPaddleBilling } from '@/lib/paddle-billing';
import { creemSelected } from '@/lib/billing-provider';
import { openCreemBilling } from '@/lib/creem-billing';

function assertMode(row: Record<string, any>) {
  if (row.provider_customer_id && !String(row.provider_customer_id).startsWith('cus_')) throw new WorkspaceError(translate('en', "server.messages.this.workspace.uses.another.payment.provider"), 409, "server.messages.this.workspace.uses.another.payment.provider");
  if (row.provider_mode && row.provider_mode !== stripeBillingConfiguration().mode) throw new WorkspaceError(translate('fr', "server.messages.this.workspace.has.a.payment.in.another.stripe.environment.use.separate.environments.for.testing.and"), 409, "server.messages.this.workspace.has.a.payment.in.another.stripe.environment.use.separate.environments.for.testing.and");
}
function* ownerGuard(organizationId: string, userId: string): Generator<IdentityQuery, void, IdentityResult> {
  const member = (yield { sql: "SELECT m.role FROM organization_memberships m JOIN organizations o ON o.id=m.organization_id LEFT JOIN internal_user_state state ON state.user_id=m.user_id WHERE m.organization_id=$1 AND m.user_id=$2 AND m.status='active' AND o.status='active' AND COALESCE(state.status,'active')='active'", params: [organizationId, userId] }).rows[0];
  if (member?.role !== 'owner') throw new WorkspaceError(translate('fr', "server.messages.billing.access.is.restricted.to.active.workspace.owners"), 403, "server.messages.billing.access.is.restricted.to.active.workspace.owners");
}
export async function openBilling(_req: Request, workspace: WorkspaceSummary, user: { id: string; email: string; name?: string }, body: Record<string, unknown>) {
  if (creemSelected()) return openCreemBilling(_req, workspace, user, body);
  if (paddleSelected()) return openPaddleBilling(_req, workspace, user, body);
  await ensureWorkspaces();
  if (workspace.role !== 'owner') throw new WorkspaceError(translate('fr', "server.messages.billing.is.restricted.to.owners"), 403, "server.messages.billing.is.restricted.to.owners");
  const configuration = stripeBillingConfiguration();
  if (!configuration.ready) throw new WorkspaceError(translate('fr', "server.messages.configure.stripe.the.webhook.and.the.public.application.url.before.continuing"), 503, "server.messages.configure.stripe.the.webhook.and.the.public.application.url.before.continuing");
  const pool = getIdentityPool();
  const subscription = (await pool.query('SELECT * FROM subscriptions WHERE organization_id=$1', [workspace.id])).rows[0];
  if (!subscription) throw new WorkspaceError(translate('fr', "server.messages.subscription.not.found"), 404, "server.messages.subscription.not.found");
  assertMode(subscription);
  await identityTransaction(ownerGuard(workspace.id, user.id));
  const returnUrl = new URL(`/w/${workspace.slug}/billing`, configuration.appUrl!).toString();
  if (body.action === 'portal') {
    if (!subscription.provider_customer_id) throw new WorkspaceError(translate('fr', "server.messages.the.portal.will.be.available.after.your.first.subscription"), 409, "server.messages.the.portal.will.be.available.after.your.first.subscription");
    const portal = await stripe('billing_portal/sessions', new URLSearchParams({ customer: subscription.provider_customer_id, return_url: returnUrl }));
    return { url: stripeHostedUrl(portal.url, true) };
  }
  const previous = (await pool.query('SELECT * FROM billing_checkout_intents WHERE organization_id=$1', [workspace.id])).rows[0];
  if (previous) assertMode(previous);
  if (body.action === 'cancel-checkout') {
    if (!previous?.session_id) throw new WorkspaceError(translate('fr', "server.messages.no.pending.checkout.to.close"), 409, "server.messages.no.pending.checkout.to.close");
    const session = await stripe(`checkout/sessions/${encodeURIComponent(previous.session_id)}`);
    assertStripeObjectMode(session);
    if (session.metadata?.organization_id !== workspace.id || session.status === 'complete') throw new WorkspaceError(translate('fr', "server.messages.this.checkout.cannot.be.closed.its.confirmation.may.be.processing"), 409, "server.messages.this.checkout.cannot.be.closed.its.confirmation.may.be.processing");
    if (session.status === 'open') await stripe(`checkout/sessions/${encodeURIComponent(previous.session_id)}/expire`, new URLSearchParams(), `expire-${previous.idempotency_key}`);
    function* clear(): Generator<IdentityQuery, void, IdentityResult> {
      yield* ownerGuard(workspace.id, user.id);
      yield { sql: 'DELETE FROM billing_checkout_intents WHERE organization_id=$1 AND session_id=$2', params: [workspace.id, previous.session_id] };
      yield auditQuery(workspace.id, user.email, 'billing.checkout_closed');
    }
    await identityTransaction(clear()); return { closed: true };
  }
  if (body.action !== 'checkout' || (body.interval !== undefined && !['month', 'year'].includes(String(body.interval)))) throw new WorkspaceError(translate('fr', "server.messages.invalid.billing.action.or.interval"), 400, "server.messages.invalid.billing.action.or.interval");
  const interval = body.interval === 'year' ? 'year' : 'month';
  const plan = (await plans()).find(plan => plan.key === body.plan);
  if (!plan) throw new WorkspaceError(translate('fr', "server.messages.unknown.plan"), 400, "server.messages.unknown.plan");
  const price = await validateStripePlanPrice(plan, interval);
  if (subscription.provider_subscription_id && !['canceled', 'incomplete_expired'].includes(subscription.status)) throw new WorkspaceError(translate('fr', "server.messages.manage.your.existing.subscription.through.the.billing.portal"), 409, "server.messages.manage.your.existing.subscription.through.the.billing.portal");
  if (previous?.session_id) {
    const session = await stripe(`checkout/sessions/${encodeURIComponent(previous.session_id)}`);
    assertStripeObjectMode(session);
    if (session.mode !== 'subscription' || session.metadata?.organization_id !== workspace.id) throw new WorkspaceError(translate('fr', "server.messages.inconsistent.stripe.session"), 409, "server.messages.inconsistent.stripe.session");
    if (session.status === 'open') {
      const originalPrice = previous.request_body ? new URLSearchParams(previous.request_body).get('line_items[0][price]') : price.id;
      if (previous.plan_key !== plan.key || previous.billing_interval !== interval || originalPrice !== price.id) throw new WorkspaceError(translate('fr', "server.messages.close.the.current.checkout.before.choosing.another.price"), 409, "server.messages.close.the.current.checkout.before.choosing.another.price");
      return { url: stripeHostedUrl(session.url) };
    }
    if (session.status === 'complete') throw new WorkspaceError(translate('fr', "server.messages.payment.submitted.secure.confirmation.from.stripe.is.in.progress"), 409, "server.messages.payment.submitted.secure.confirmation.from.stripe.is.in.progress");
    await pool.query('DELETE FROM billing_checkout_intents WHERE organization_id=$1 AND session_id=$2', [workspace.id, previous.session_id]);
  }
  const values = new URLSearchParams({ mode: 'subscription', 'line_items[0][price]': price.id, 'line_items[0][quantity]': '1', client_reference_id: workspace.id, 'metadata[organization_id]': workspace.id, 'metadata[axly_billing_mode]': configuration.mode, 'subscription_data[metadata][organization_id]': workspace.id, 'subscription_data[metadata][axly_billing_mode]': configuration.mode, success_url: `${returnUrl}?checkout=complete`, cancel_url: `${returnUrl}?checkout=canceled` });
  if (subscription.provider_customer_id) values.set('customer', subscription.provider_customer_id); else values.set('customer_email', user.email);
  if (plan.trial_days && !subscription.provider_customer_id) values.set('subscription_data[trial_period_days]', String(plan.trial_days));
  let key = '', requestBody = '';
  function* reserve(): Generator<IdentityQuery, void, IdentityResult> {
    yield* ownerGuard(workspace.id, user.id);
    const current = (yield { sql: 'SELECT * FROM subscriptions WHERE organization_id=$1', params: [workspace.id] }).rows[0];
    assertMode(current);
    if (current.provider_subscription_id && !['canceled', 'incomplete_expired'].includes(String(current.status))) throw new WorkspaceError(translate('fr', "server.messages.a.subscription.already.exists.open.the.billing.portal"), 409, "server.messages.a.subscription.already.exists.open.the.billing.portal");
    const pending = (yield { sql: 'SELECT * FROM billing_checkout_intents WHERE organization_id=$1', params: [workspace.id] }).rows[0];
    if (pending) {
      assertMode(pending);
      if (pending.plan_key !== plan!.key || pending.billing_interval !== interval || !pending.request_body || new URLSearchParams(String(pending.request_body)).get('line_items[0][price]') !== price.id) throw new WorkspaceError(translate('fr', "server.messages.another.subscription.is.already.being.created.close.it.before.retrying"), 409, "server.messages.another.subscription.is.already.being.created.close.it.before.retrying");
      if (Date.now() - new Date(String(pending.created_at)).getTime() > 23 * 3600000) throw new WorkspaceError(translate('fr', "server.messages.this.unconfirmed.attempt.must.be.checked.with.stripe.before.retrying"), 409, "server.messages.this.unconfirmed.attempt.must.be.checked.with.stripe.before.retrying");
      key = String(pending.idempotency_key); requestBody = String(pending.request_body);
    } else {
      if (current.provider_subscription_id) {
        yield { sql: 'INSERT INTO billing_retired_subscriptions (provider_mode,subscription_id,organization_id,retired_at) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', params: [configuration.mode, current.provider_subscription_id, workspace.id, new Date().toISOString()] };
        yield { sql: "UPDATE subscriptions SET provider_subscription_id=NULL,status='configuration_pending',cancel_at_period_end=0,provider_event_created=0 WHERE organization_id=$1", params: [workspace.id] };
      }
      key = randomUUID(); requestBody = values.toString();
      yield { sql: 'INSERT INTO billing_checkout_intents (organization_id,idempotency_key,plan_key,billing_interval,provider_mode,request_body,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)', params: [workspace.id, key, plan!.key, interval, configuration.mode, requestBody, new Date().toISOString()] };
    }
  }
  await identityTransaction(reserve());
  const checkout = await stripe('checkout/sessions', new URLSearchParams(requestBody), key);
  assertStripeObjectMode(checkout);
  if (checkout.mode !== 'subscription' || checkout.metadata?.organization_id !== workspace.id) throw new WorkspaceError(translate('fr', "server.messages.inconsistent.stripe.session"), 409, "server.messages.inconsistent.stripe.session");
  const url = stripeHostedUrl(checkout.url);
  await pool.query('UPDATE billing_checkout_intents SET session_id=$1,url=$2 WHERE organization_id=$3 AND idempotency_key=$4', [checkout.id, url, workspace.id, key]);
  const audit = auditQuery(workspace.id, user.email, 'billing.checkout_requested', `${plan.key}/${interval}/${configuration.mode}`);
  await pool.query(audit.sql, audit.params);
  return { url };
}

const SUBSCRIPTION_EVENTS = new Set(['customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted', 'customer.subscription.paused', 'customer.subscription.resumed']);
const INVOICE_EVENTS = new Set(['invoice.paid', 'invoice.payment_succeeded', 'invoice.payment_failed', 'invoice.payment_action_required', 'invoice.marked_uncollectible', 'invoice.voided']);
const CHECKOUT_EVENTS = new Set(['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed']);

export async function consumeStripeEvent(event: Record<string, any>): Promise<void> {
  await ensureWorkspaces();
  if (typeof event.id !== 'string' || !/^evt_[A-Za-z0-9]+$/.test(event.id) || typeof event.type !== 'string' || !Number.isSafeInteger(event.created)) throw new WorkspaceError(translate('fr', "server.messages.invalid.stripe.event"), 400, "server.messages.invalid.stripe.event");
  assertStripeObjectMode(event);
  const pool = getIdentityPool(), mode = stripeBillingConfiguration().mode;
  if ((await pool.query('SELECT id FROM billing_events WHERE id=$1', [event.id])).rows.length) return;
  const object = event.data?.object;
  let subscriptionId: unknown;
  let checkout: Record<string, any> | undefined;
  if (CHECKOUT_EVENTS.has(event.type) || event.type === 'checkout.session.expired') {
    if (typeof object?.id !== 'string' || !/^cs_[A-Za-z0-9_]+$/.test(object.id)) throw new WorkspaceError(translate('fr', "server.messages.invalid.session"), 400, "server.messages.invalid.session");
    checkout = await stripe(`checkout/sessions/${encodeURIComponent(object.id)}`);
    assertStripeObjectMode(checkout);
    if (checkout.mode !== 'subscription' || !checkout.metadata?.organization_id) return;
    if (event.type === 'checkout.session.expired') {
      if (checkout.status !== 'expired') return;
      const organizationId = checkout.metadata.organization_id, sessionId = checkout.id;
      function* expire(): Generator<IdentityQuery, void, IdentityResult> {
        if ((yield { sql: 'SELECT id FROM billing_events WHERE id=$1', params: [event.id] }).rows.length) return;
        const pending = (yield { sql: 'SELECT session_id FROM billing_checkout_intents WHERE organization_id=$1 AND provider_mode=$2', params: [organizationId, mode] }).rows[0];
        if (pending?.session_id !== sessionId) return;
        yield { sql: 'DELETE FROM billing_checkout_intents WHERE organization_id=$1 AND session_id=$2', params: [organizationId, sessionId] };
        yield { sql: 'INSERT INTO billing_events (id,received_at) VALUES ($1,$2)', params: [event.id, new Date().toISOString()] };
      }
      await identityTransaction(expire()); return;
    }
    subscriptionId = checkout.subscription;
  } else if (SUBSCRIPTION_EVENTS.has(event.type)) subscriptionId = object?.id;
  else if (INVOICE_EVENTS.has(event.type)) {
    if (typeof object?.id !== 'string' || !/^in_[A-Za-z0-9]+$/.test(object.id)) return;
    const invoice = await stripe(`invoices/${encodeURIComponent(object.id)}`); assertStripeObjectMode(invoice);
    subscriptionId = invoice.parent?.subscription_details?.subscription ?? invoice.subscription;
  } else return;
  if (typeof subscriptionId !== 'string' || !/^sub_[A-Za-z0-9]+$/.test(subscriptionId)) return;
  const subscription = await stripe(`subscriptions/${encodeURIComponent(subscriptionId)}?expand[]=latest_invoice`);
  assertStripeObjectMode(subscription);
  const organizationId = subscription.metadata?.organization_id;
  if (typeof organizationId !== 'string') return;
  const local = (await pool.query('SELECT * FROM subscriptions WHERE organization_id=$1', [organizationId])).rows[0];
  if (!local) return;
  assertMode(local);
  if (typeof subscription.customer !== 'string' || (local.provider_customer_id && local.provider_customer_id !== subscription.customer)) throw new WorkspaceError(translate('fr', "server.messages.inconsistent.stripe.account"), 409, "server.messages.inconsistent.stripe.account");
  if ((await pool.query('SELECT subscription_id FROM billing_retired_subscriptions WHERE provider_mode=$1 AND subscription_id=$2', [mode, subscription.id])).rows.length) return;
  if (local.provider_subscription_id && local.provider_subscription_id !== subscription.id) return;
  const item = subscription.items?.data?.[0];
  const offer = (await plans(true)).find(plan => plan.monthly_price_id === item?.price?.id || plan.yearly_price_id === item?.price?.id);
  if (!offer || subscription.items.data.length !== 1 || item.quantity !== 1 || !['month', 'year'].includes(item.price.recurring?.interval) || item.price.recurring.interval_count !== 1 || item.price.recurring.usage_type !== 'licensed' || item.price.billing_scheme !== 'per_unit' || item.price.transform_quantity || item.price.id !== (item.price.recurring.interval === 'month' ? offer.monthly_price_id : offer.yearly_price_id) || String(item.price.currency).toUpperCase() !== offer.currency || (item.price.recurring.interval === 'month' && item.price.unit_amount !== offer.monthly_amount)) throw new WorkspaceError(translate('fr', "server.messages.the.stripe.subscription.does.not.match.an.authorized.plan"), 409, "server.messages.the.stripe.subscription.does.not.match.an.authorized.plan");
  if (!local.provider_subscription_id) {
    const intent = (await pool.query('SELECT * FROM billing_checkout_intents WHERE organization_id=$1', [organizationId])).rows[0];
    if (!intent?.session_id) return;
    assertMode(intent);
    checkout ??= await stripe(`checkout/sessions/${encodeURIComponent(intent.session_id)}`);
    assertStripeObjectMode(checkout);
    if (checkout.id !== intent.session_id || checkout.mode !== 'subscription' || checkout.metadata?.organization_id !== organizationId || checkout.subscription !== subscription.id || checkout.customer !== subscription.customer || checkout.status !== 'complete') return;
  }
  let status = String(subscription.status);
  if (!['incomplete', 'incomplete_expired', 'trialing', 'active', 'past_due', 'canceled', 'unpaid', 'paused'].includes(status)) throw new WorkspaceError(translate('fr', "server.messages.unknown.stripe.status"), 409, "server.messages.unknown.stripe.status");
  const invoice = subscription.latest_invoice;
  if (status === 'active' && (!invoice || typeof invoice !== 'object' || invoice.status !== 'paid')) status = 'incomplete';
  if (subscription.pause_collection && status === 'active') status = 'paused';
  const periodEnd = Number(item.current_period_end);
  const end = Number.isFinite(periodEnd) && periodEnd > 0 ? new Date(periodEnd * 1000).toISOString() : null;
  const trialEnd = subscription.trial_end ? new Date(subscription.trial_end * 1000).toISOString() : null;
  function* confirm(): Generator<IdentityQuery, void, IdentityResult> {
    if ((yield { sql: 'SELECT id FROM billing_events WHERE id=$1', params: [event.id] }).rows.length) return;
    const current = (yield { sql: 'SELECT * FROM subscriptions WHERE organization_id=$1', params: [organizationId] }).rows[0];
    if (!current) return;
    assertMode(current);
    if ((current.provider_subscription_id && current.provider_subscription_id !== subscription.id) || (current.provider_customer_id && current.provider_customer_id !== subscription.customer)) return;
    if ((yield { sql: 'SELECT subscription_id FROM billing_retired_subscriptions WHERE provider_mode=$1 AND subscription_id=$2', params: [mode, subscription.id] }).rows.length) return;
    if (!current.provider_subscription_id) {
      const pending = (yield { sql: 'SELECT session_id FROM billing_checkout_intents WHERE organization_id=$1', params: [organizationId] }).rows[0];
      if (!checkout || pending?.session_id !== checkout.id) return;
    }
    yield { sql: 'INSERT INTO billing_events (id,received_at) VALUES ($1,$2)', params: [event.id, new Date().toISOString()] };
    if (Number(current.provider_event_created ?? 0) > event.created) return;
    yield { sql: 'UPDATE subscriptions SET plan_key=$1,status=$2,billing_interval=$3,provider_customer_id=$4,provider_subscription_id=$5,current_period_end=$6,trial_end=$7,provider_mode=$8,cancel_at_period_end=$9,provider_event_created=$10,updated_at=$11 WHERE organization_id=$12', params: [offer!.key, status, item.price.recurring.interval, subscription.customer, subscription.id, end, trialEnd, mode, subscription.cancel_at_period_end ? 1 : 0, event.created, new Date().toISOString(), organizationId] };
    yield { sql: 'DELETE FROM billing_checkout_intents WHERE organization_id=$1', params: [organizationId] };
    yield auditQuery(organizationId, 'stripe', 'subscription.confirmed', `${status}/${mode}`);
  }
  await identityTransaction(confirm());
}
