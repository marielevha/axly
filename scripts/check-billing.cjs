const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createHmac } = require('node:crypto');
const ts = require('typescript');
const output = ts.transpileModule(readFileSync('lib/workspace-billing.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
let local = { provider_subscription_id: 'sub_current', provider_customer_id: 'cus_test' };
let incomingId = 'sub_current', updates = 0, processed = new Set();
const offer = { key: 'team', monthly_price_id: 'price_test', yearly_price_id: null };
async function query(sql, params) {
  if (sql.startsWith('SELECT id FROM billing_events')) return { rows: processed.has(params[0]) ? [{ id: params[0] }] : [] };
  if (sql.startsWith('SELECT session_id')) return { rows: [{ session_id: 'cs_known' }] };
  if (sql.startsWith('SELECT')) return { rows: [local] };
  if (sql.startsWith('INSERT INTO billing_events')) processed.add(params[0]);
  if (sql.startsWith('UPDATE subscriptions')) updates++;
  return { rows: [], rowCount: 1 };
}
class WorkspaceError extends Error {}
const stubs = {
  '@/lib/db': { getIdentityPool: () => ({ query }) },
  '@/lib/workspaces': { plans: async () => [offer], auditQuery: () => ({ sql: 'AUDIT', params: [] }), WorkspaceError },
  '@/lib/identity-transaction': { identityTransaction: async generator => {
    const before = new Set(processed), count = updates;
    try { let step = generator.next({ rows: [] }); while (!step.done) step = generator.next(await query(step.value.sql, step.value.params)); return step.value; }
    catch (error) { processed = before; updates = count; throw error; }
  } },
};
const loaded = { exports: {} };
new Function('require', 'module', 'exports', output)(name => stubs[name] || require(name), loaded, loaded.exports);
const { verifyStripeSignature, consumeStripeEvent } = loaded.exports;
async function main() {
  const body = Buffer.from('{"id":"evt_test"}'), secret = 'unit-test-only', now = Date.now(), stamp = Math.floor(now / 1000);
  const signature = createHmac('sha256', secret).update(stamp + '.').update(body).digest('hex');
  assert.equal(verifyStripeSignature(body, `t=${stamp},v1=${signature}`, secret, now), true);
  assert.equal(verifyStripeSignature(Buffer.from('{}'), `t=${stamp},v1=${signature}`, secret, now), false);
  assert.equal(verifyStripeSignature(body, `t=${stamp},v1=${signature}`, secret, now + 301000), false);
  assert.equal(verifyStripeSignature(body, 'invalid', secret, now), false);
  process.env.STRIPE_SECRET_KEY = 'unit-test-only';
  global.fetch = async () => ({ ok: true, json: async () => ({ id: incomingId, customer: 'cus_test', metadata: { organization_id: 'org_test' }, status: 'active', items: { data: [{ quantity: 1, price: { id: 'price_test', recurring: { interval: 'month' } } }] } }) });
  const event = id => ({ id, type: 'customer.subscription.updated', data: { object: { id: incomingId } } });
  await consumeStripeEvent(event('evt_current')); assert.equal(updates, 1);
  await consumeStripeEvent(event('evt_current')); assert.equal(updates, 1);
  incomingId = 'sub_retired'; await consumeStripeEvent(event('evt_old')); assert.equal(updates, 1);
  local = { provider_subscription_id: null, provider_customer_id: null };
  await assert.rejects(consumeStripeEvent(event('evt_unlinked'))); assert.equal(updates, 1);
  await consumeStripeEvent({ id: 'evt_checkout', type: 'checkout.session.completed', data: { object: { id: 'cs_known', subscription: incomingId } } });
  assert.equal(updates, 2);
  console.log('Billing signature, altered payload, expiration, replay, retired subscription and checkout linkage: PASS (mock provider)');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
