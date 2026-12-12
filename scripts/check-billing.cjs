const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createHmac } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const ts = require('typescript');
// All state and payments are in-memory doubles; no application data or Stripe account is accessed.
const database = new DatabaseSync(':memory:');
database.function('now', () => new Date().toISOString());
database.exec("PRAGMA foreign_keys=ON; CREATE TABLE internal_users (id text PRIMARY KEY,email text,name text); CREATE TABLE internal_user_state (user_id text PRIMARY KEY,status text); INSERT INTO internal_users VALUES ('owner','owner@test.invalid','Owner'),('viewer','viewer@test.invalid','Viewer');");
function querySync(sql, params = []) {
  if (!params.length && /CREATE TABLE/.test(sql)) {
    for (const part of sql.split(';').map(v => v.trim()).filter(Boolean)) {
      const alter = part.match(/^ALTER TABLE (\w+) ADD COLUMN IF NOT EXISTS (\w+) (.+)$/);
      if (alter) { if (!database.prepare(`PRAGMA table_info(${alter[1]})`).all().some(c => c.name === alter[2])) database.exec(`ALTER TABLE ${alter[1]} ADD COLUMN ${alter[2]} ${alter[3]}`); }
      else database.exec(part.replace(/DEFAULT now\(\)/g, 'DEFAULT (now())'));
    }
    return { rows: [], rowCount: 0 };
  }
  const values = [], converted = sql.replace(/\$(\d+)/g, (_, n) => { values.push(params[Number(n) - 1]); return '?'; });
  const statement = database.prepare(converted);
  if (statement.columns().length) { const rows = statement.all(...values); return { rows, rowCount: rows.length }; }
  return { rows: [], rowCount: statement.run(...values).changes };
}
const pool = { database, querySync, query: async (...args) => querySync(...args) }, modules = new Map();
const stubs = { '@/lib/db': { getIdentityPool: () => pool }, '@/lib/database-config': { databaseProvider: 'sqlite' }, '@/lib/auth/internal': { ensureInternalAuth: async () => {} }, '@/lib/auth/session': {}, '@/lib/sqlite-pool': {} };
function load(name) {
  if (stubs[name]) return stubs[name]; if (!name.startsWith('@/')) return require(name);
  if (modules.has(name)) return modules.get(name).exports;
  const mod = { exports: {} }; modules.set(name, mod);
  const code = ts.transpileModule(readFileSync(name.slice(2) + '.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'module', 'exports', code)(load, mod, mod.exports); return mod.exports;
}
Object.assign(process.env, { STRIPE_SECRET_KEY: 'sk_test_fixture', STRIPE_WEBHOOK_SECRET: 'whsec_fixture', STRIPE_BILLING_MODE: 'test', NEXT_PUBLIC_APP_URL: 'http://localhost:3100' });
const { ensureWorkspaces, plans } = load('@/lib/workspaces');
const { openBilling, consumeStripeEvent, verifyStripeSignature } = load('@/lib/workspace-billing');
const { stripeBillingConfiguration, validateStripePlanPrice, stripeHostedUrl } = load('@/lib/stripe-billing');
let price = { id: 'price_starter', livemode: false, active: true, type: 'recurring', currency: 'usd', unit_amount: 499, billing_scheme: 'per_unit', recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' } };
let checkout = { id: 'cs_test_fixture', livemode: false, mode: 'subscription', status: 'open', metadata: { organization_id: 'org' }, url: 'https://checkout.stripe.com/c/pay/fixture', subscription: 'sub_fixture', customer: 'cus_fixture' };
let subscription = { id: 'sub_fixture', livemode: false, customer: 'cus_fixture', metadata: { organization_id: 'org' }, status: 'active', latest_invoice: { status: 'paid' }, items: { data: [{ quantity: 1, price, current_period_end: 1800000000 }] }, cancel_at_period_end: false };
const calls = [];
let failCheckout = false;
global.fetch = async (url, options = {}) => {
  const path = new URL(url).pathname; calls.push({ path, ...options, body: options.body?.toString() });
  let data;
  if (path.startsWith('/v1/prices/')) data = price;
  else if (path === '/v1/checkout/sessions') { if (failCheckout) { failCheckout = false; throw new Error('Simulated connection loss'); } data = checkout; }
  else if (path.endsWith('/expire')) { checkout.status = 'expired'; data = checkout; }
  else if (path.startsWith('/v1/checkout/sessions/')) data = checkout;
  else if (path.startsWith('/v1/subscriptions/')) data = subscription;
  else if (path.startsWith('/v1/invoices/')) data = { id: 'in_fixture', livemode: false, parent: { subscription_details: { subscription: subscription.id } } };
  else if (path === '/v1/billing_portal/sessions') data = { url: 'https://billing.stripe.com/p/session/fixture' };
  else throw new Error('Unexpected path: ' + path);
  return { ok: true, json: async () => structuredClone(data) };
};
const workspace = { id: 'org', slug: 'fixture', role: 'owner' }, user = { id: 'owner', email: 'owner@test.invalid' }, request = new Request('http://localhost:3100/api/workspaces/fixture/billing');
const start = () => openBilling(request, workspace, user, { action: 'checkout', plan: 'starter', interval: 'month' });
const event = (id, type = 'customer.subscription.updated', created = 100) => ({ id, type, created, livemode: false, data: { object: { id: type.startsWith('checkout.') ? checkout.id : type.startsWith('invoice.') ? 'in_fixture' : subscription.id } } });
const local = () => database.prepare('SELECT * FROM subscriptions WHERE organization_id=?').get('org');
async function main() {
  await ensureWorkspaces(); await ensureWorkspaces();
  database.exec("INSERT INTO organizations (id,name,slug,created_at) VALUES ('org','Fixture','fixture','now'); INSERT INTO organization_memberships (organization_id,user_id,role,status,joined_at) VALUES ('org','owner','owner','active','now'),('org','viewer','viewer','active','now'); INSERT INTO subscriptions (organization_id,plan_key,updated_at) VALUES ('org','starter','now'); UPDATE subscription_plans SET monthly_price_id='price_starter' WHERE key='starter';");
  const raw = Buffer.from('{"id":"evt_fixture"}'), stamp = Math.floor(Date.now() / 1000), sig = createHmac('sha256','whsec_fixture').update(stamp + '.').update(raw).digest('hex');
  assert.equal(verifyStripeSignature(raw, `t=${stamp},v1=bad,v1=${sig}`, 'whsec_fixture'), true);
  assert.equal(verifyStripeSignature(Buffer.from('{}'), `t=${stamp},v1=${sig}`, 'whsec_fixture'), false);
  assert.equal(verifyStripeSignature(raw, `t=${stamp},v1=${sig}`, 'whsec_fixture', Date.now() + 301000), false);
  assert.equal(stripeBillingConfiguration().ready, true);
  process.env.STRIPE_BILLING_MODE = 'live'; assert.equal(stripeBillingConfiguration().ready, false); process.env.STRIPE_BILLING_MODE = 'test';
  await assert.rejects(openBilling(request, { ...workspace, role: 'viewer' }, { id: 'viewer' }, { action: 'checkout' }), e => e.status === 403);
  database.exec("UPDATE organization_memberships SET status='revoked' WHERE user_id='owner'"); await assert.rejects(start(), e => e.status === 403); database.exec("UPDATE organization_memberships SET status='active' WHERE user_id='owner'");
  const plan = (await plans())[0];
  for (const change of [{ unit_amount: 999 }, { currency: 'eur' }, { livemode: true }, { recurring: { interval: 'year', interval_count: 1, usage_type: 'licensed' } }, { recurring: { interval: 'month', interval_count: 1, usage_type: 'metered' } }]) {
    const before = price; price = { ...price, ...change }; await assert.rejects(validateStripePlanPrice(plan, 'month'), e => e.status === 409); price = before;
  }
  assert.throws(() => stripeHostedUrl('https://evil.invalid/')); assert.throws(() => stripeHostedUrl('http://checkout.stripe.com/'));
  failCheckout = true; await assert.rejects(start(), e => e.status === 502);
  const reserved = database.prepare('SELECT * FROM billing_checkout_intents').get();
  await start(); const posted = calls.filter(c => c.path === '/v1/checkout/sessions');
  assert.equal(posted.length, 2); assert.equal(posted[0].headers['Idempotency-Key'], posted[1].headers['Idempotency-Key']); assert.equal(posted[0].body, posted[1].body); assert.equal(new URLSearchParams(posted[1].body).get('line_items[0][quantity]'), '1'); assert.equal(reserved.provider_mode, 'test');
  await start(); assert.equal(calls.filter(c => c.path === '/v1/checkout/sessions').length, 2);
  assert.equal(local().status, 'configuration_pending', 'Creating/returning from checkout must not activate access');
  await consumeStripeEvent(event('evt_open')); assert.equal(local().provider_subscription_id, null, 'A subscription cannot attach before checkout is complete');
  checkout.status = 'complete'; subscription.latest_invoice.status = 'open';
  await consumeStripeEvent(event('evt_unpaid', 'checkout.session.completed')); assert.equal(local().status, 'incomplete');
  subscription.latest_invoice.status = 'paid'; await consumeStripeEvent(event('evt_paid','invoice.paid',101)); assert.equal(local().status, 'active');
  await consumeStripeEvent(event('evt_paid','invoice.paid',101)); assert.equal(database.prepare('SELECT count(*) AS n FROM billing_events WHERE id=?').get('evt_paid').n, 1);
  await assert.rejects(consumeStripeEvent({ ...event('evt_live'), livemode: true }), e => e.status === 409);
  await assert.rejects(start(), e => e.status === 409);
  subscription.status = 'past_due'; await consumeStripeEvent(event('evt_failed','invoice.payment_failed',102)); assert.equal(local().status, 'past_due');
  subscription.status = 'active'; await consumeStripeEvent(event('evt_stale','customer.subscription.updated',99)); assert.equal(local().status, 'past_due');
  subscription.status = 'canceled'; await consumeStripeEvent(event('evt_cancel','customer.subscription.deleted',103)); assert.equal(local().status, 'canceled');
  const portal = await openBilling(request,workspace,user,{ action:'portal' }); assert.ok(portal.url.startsWith('https://billing.stripe.com/'));
  checkout = { ...checkout, id: 'cs_test_second', status: 'open', subscription: 'sub_second' };
  await start(); assert.equal(local().provider_subscription_id, null); assert.equal(database.prepare('SELECT count(*) AS n FROM billing_retired_subscriptions').get().n, 1);
  await consumeStripeEvent(event('evt_retired','customer.subscription.updated',104)); assert.equal(local().provider_subscription_id,null);
  await openBilling(request,workspace,user,{ action:'cancel-checkout' }); assert.equal(database.prepare('SELECT count(*) AS n FROM billing_checkout_intents').get().n,0);
  checkout.status='open'; await start(); checkout.status='complete'; subscription={ ...subscription,id:'sub_second',status:'trialing',trial_end:1800000000 };
  await consumeStripeEvent(event('evt_trial','checkout.session.completed',105)); assert.equal(local().status,'trialing');
  subscription.status='active'; subscription.cancel_at_period_end=true; await consumeStripeEvent(event('evt_renew','invoice.paid',106)); assert.equal(local().cancel_at_period_end,1);
  // Exercise the actual webhook route with raw bodies, including payloads without Content-Length.
  const webhook = load('@/app/api/billing/webhook/route');
  const sendWebhook = (payload, signature) => webhook.POST(new Request('http://localhost:3100/api/billing/webhook', { method: 'POST', headers: { 'stripe-signature': signature ?? 'bad' }, body: payload }));
  assert.equal((await sendWebhook('{}')).status,400);
  assert.equal((await sendWebhook('x'.repeat(1000001))).status,413);
  async function signed(payload) { const raw=Buffer.from(payload), timestamp=Math.floor(Date.now()/1000), signature=createHmac('sha256','whsec_fixture').update(timestamp+'.').update(raw).digest('hex'); return sendWebhook(raw,`t=${timestamp},v1=${signature}`); }
  assert.equal((await signed('null')).status,400); assert.equal((await signed('not-json')).status,400);
  assert.equal((await signed(JSON.stringify(event('evt_http','invoice.paid',107)))).status,200);
  stubs['@/lib/authz'] = { getAccess: async req => req.headers.get('x-test-admin') ? { role: 'Administrateur' } : null };
  const platform=load('@/app/api/platform/organizations/route');
  const adminRequest=(body,admin=true) => new Request('http://localhost:3100/api/platform/organizations',{method:'POST',headers:{Origin:'http://localhost:3100','Content-Type':'application/json',...(admin?{'x-test-admin':'1'}:{})},body:JSON.stringify(body)});
  assert.equal((await platform.POST(adminRequest({action:'verify-price',key:'starter'},false))).status,403);
  assert.equal((await platform.POST(adminRequest({action:'verify-price',key:'starter'}))).status,200);
  const configurationResponse=await platform.GET(adminRequest({})); const safe=await configurationResponse.json(); assert.equal(safe.billing.mode,'test'); assert.ok(!JSON.stringify(safe).includes('sk_test_fixture'));
  const mappingChange=await platform.PATCH(adminRequest({action:'plan',key:'starter',monthlyAmount:499,currency:'USD',seatLimit:null,trialDays:null,monthlyPriceId:'price_changed',yearlyPriceId:null})); assert.equal(mappingChange.status,409);
  console.log('PASS: Stripe price/mode/owner checks, immutable checkout retries, pending payment, paid invoices, replay, stale events, failed renewal, cancellation, re-subscription, trial and portal (mock Stripe, in-memory SQLite).');
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => database.close());
