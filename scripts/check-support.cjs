const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { randomBytes, createHmac } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const ts = require('typescript');
// An in-memory database and provider double. Never opens the application database.
const database = new DatabaseSync(':memory:');
database.function('now', () => new Date().toISOString());
database.exec("PRAGMA foreign_keys=ON; CREATE TABLE internal_users (id text PRIMARY KEY,name text,email text,role text); CREATE TABLE internal_user_state (user_id text PRIMARY KEY,status text); INSERT INTO internal_users VALUES ('admin','Admin','admin@test.invalid','Administrateur'),('member','Member','member@test.invalid','Contributeur');");
function querySync(sql, params = []) {
  if (!params.length && /CREATE TABLE/.test(sql)) { database.exec(sql.replace(/DEFAULT now\(\)/g, 'DEFAULT (now())')); return { rows: [], rowCount: 0 }; }
  const values = [], converted = sql.replace(/\$(\d+)/g, (_, n) => { values.push(params[Number(n) - 1]); return '?'; });
  const statement = database.prepare(converted);
  if (statement.columns().length) { const rows = statement.all(...values); return { rows, rowCount: rows.length }; }
  return { rows: [], rowCount: statement.run(...values).changes };
}
const pool = { database, querySync, query: async (...args) => querySync(...args) }, modules = new Map();
let providerCalls = 0, captures = 0;
const provider = { configurationIssues: () => [], checkout: async input => { providerCalls++; return { id: 'cs_' + input.id, url: 'https://checkout.example.invalid/' + input.id }; }, capture: async () => { captures++; } };
const stubs = {
  '@/lib/db': { getIdentityPool: () => pool },
  '@/lib/database-config': { databaseProvider: 'sqlite' },
  '@/lib/auth/internal': { ensureInternalAuth: async () => {} },
  '@/lib/auth/session': { getSessionFromRequest: async req => { const id = req.headers.get('x-test-user'); return id ? { sub: id, name: id, email: id + '@test.invalid' } : null; } },
};
function load(name) {
  if (stubs[name]) return stubs[name];
  if (!name.startsWith('@/')) return require(name);
  if (modules.has(name)) return modules.get(name).exports;
  const mod = { exports: {} }; modules.set(name, mod);
  const source = readFileSync(join(process.cwd(), name.slice(2) + '.ts'), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'module', 'exports', code)(load, mod, mod.exports);
  return mod.exports;
}
const realPayments = load('@/lib/support-payment');
stubs['@/lib/support-payment'] = { ...realPayments, supportAdapter: () => provider };
const support = load('@/lib/support');
const types = load('@/lib/support-types');
const request = user => new Request('http://localhost/api/support', { headers: { Origin: 'http://localhost', ...(user ? { 'x-test-user': user } : {}) } });
const token = () => randomBytes(32).toString('hex');
const fields = receiptToken => ({ amount: 200, currency: 'EUR', receiptToken, isAnonymous: true, name: 'Must never be stored', message: 'Merci Axly !', messagePublicationConsent: true });
async function main() {
  assert.equal(types.parseSupportAmount('3,50'), 350); assert.equal(types.parseSupportAmount('0.005'), null); assert.equal(types.parseSupportAmount('-2'), null); assert.equal(types.parseSupportAmount('2e2'), null);
  assert.equal((await support.supportPublic()).available, false);
  await assert.rejects(support.createSupportCheckout(request(), fields(token())), /préparation/);
  database.exec('UPDATE support_settings SET enabled=1,public_message_enabled=1');
  const ref = token(), body = fields(ref);
  await support.createSupportCheckout(request(), body);
  const contribution = database.prepare('SELECT * FROM support_contributions WHERE receipt_token_hash=?').get(support.supportHash(ref));
  assert.equal(contribution.user_id, null); assert.equal(contribution.supporter_name, null); assert.equal(contribution.is_anonymous, 1); assert.equal(contribution.payment_status, 'pending');
  await support.createSupportCheckout(request(), body);
  assert.equal(database.prepare('SELECT count(*) AS n FROM support_contributions').get().n, 1);
  await assert.rejects(support.createSupportCheckout(request(), { ...body, amount: 500 }), /autre formulaire/);
  for (const amount of [0, -1, 100001, 1.2]) await assert.rejects(support.createSupportCheckout(request(), { ...fields(token()), amount }));
  await assert.rejects(support.supportReceipt(token()));
  assert.equal((await support.supportReceipt(ref)).status, 'pending', 'A success URL is not proof of payment');
  assert.equal((await support.supportPublic()).messages.length, 0);
  const payment = { contributionId: contribution.id, transactionId: 'pi_test', sessionId: contribution.provider_session_id, amount: 200, currency: 'EUR', paid: true, status: 'confirmed', refunded: 0, receiptUrl: 'https://pay.stripe.com/test' };
  const event = { id: 'evt_paid', type: 'payment_intent.succeeded', created: 100 };
  await assert.rejects(support.applySupportPayment(contribution.payment_provider, event, { ...payment, amount: 500 }), /incohérente/);
  await support.applySupportPayment(contribution.payment_provider, event, payment);
  await support.applySupportPayment(contribution.payment_provider, event, payment);
  assert.equal(database.prepare('SELECT count(*) AS n FROM support_payment_events').get().n, 1);
  assert.equal((await support.supportReceipt(ref)).status, 'confirmed');
  await assert.rejects(support.supportAdminOverview(request('member')), /globale/);
  let admin = await support.supportAdminOverview(request('admin'));
  assert.equal(admin.totals[0].gross, 200); assert.equal(admin.totals[0].count, 1); assert.equal(admin.totals[0].anonymous, 1);
  await support.mutateSupportAdmin(request('admin'), { action: 'publish-message', id: contribution.id, published: true });
  const publicMessage = (await support.supportPublic()).messages[0];
  assert.equal(publicMessage.name, null); assert.ok(!JSON.stringify(publicMessage).includes('Must never'));
  await support.applySupportPayment(contribution.payment_provider, { id: 'evt_refund', type: 'refund.updated', created: 110 }, { ...payment, refunded: 50 });
  await support.applySupportPayment(contribution.payment_provider, { id: 'evt_late_fail', type: 'payment_intent.payment_failed', created: 90 }, { ...payment, paid: false, status: 'failed' });
  assert.equal((await support.supportReceipt(ref)).status, 'partially_refunded');
  await support.applySupportPayment(contribution.payment_provider, { id: 'evt_full_refund', type: 'charge.refunded', created: 120 }, { ...payment, refunded: 200 });
  assert.equal((await support.supportReceipt(ref)).status, 'refunded');
  assert.equal((await support.supportPublic()).messages.length, 0);
  // Canceled attempts do not enter confirmed revenue.
  const canceledRef = token(); await support.createSupportCheckout(request(), { ...fields(canceledRef), currency: 'EUR' });
  const canceled = database.prepare('SELECT * FROM support_contributions WHERE receipt_token_hash=?').get(support.supportHash(canceledRef));
  await support.applySupportPayment(canceled.payment_provider, { id: 'evt_cancel', type: 'checkout.session.expired', created: 130 }, { ...payment, contributionId: canceled.id, sessionId: canceled.provider_session_id, transactionId: null, paid: false, status: 'canceled' });
  admin = await support.supportAdminOverview(request('admin')); assert.equal(admin.totals[0].gross, 200); assert.equal(admin.totals[0].count, 1); assert.equal(admin.totals[0].refunded, 200);
  assert.equal((await support.supportReceipt(canceledRef)).status, 'canceled');
  const secondRef = token();
  await support.createSupportCheckout(request(), { ...fields(secondRef), messagePublicationConsent: false });
  const second = database.prepare('SELECT * FROM support_contributions WHERE receipt_token_hash=?').get(support.supportHash(secondRef));
  await support.captureSupport(secondRef); assert.equal(captures, 1);
  assert.equal((await support.supportReceipt(secondRef)).status, 'pending', 'Capture response alone does not confirm payment');
  const secondPayment = { ...payment, contributionId: second.id, sessionId: second.provider_session_id, transactionId: 'capture_two' };
  await support.applySupportPayment(second.payment_provider, { id: 'paid_two', type: 'PAYMENT.CAPTURE.COMPLETED', created: 150 }, secondPayment);
  await assert.rejects(support.mutateSupportAdmin(request('admin'), { action: 'publish-message', id: second.id, published: true }), /consentement/);
  for (const id of ['partial_refund_a', 'partial_refund_duplicate_alias']) await support.applySupportPayment(second.payment_provider, { id, type: 'PAYMENT.CAPTURE.REFUNDED', created: 155 }, { ...secondPayment, refund: { id: 'same_refund', amount: 50 } });
  assert.equal((await support.supportReceipt(secondRef)).refunded, 50, 'One refund under different webhook IDs is counted once');
  database.exec("UPDATE support_settings SET allowed_currencies='[\"EUR\",\"USD\"]'");
  const dollarRef = token(); await support.createSupportCheckout(request(), { ...fields(dollarRef), currency: 'USD', amount: 500 });
  const dollar = database.prepare('SELECT * FROM support_contributions WHERE receipt_token_hash=?').get(support.supportHash(dollarRef));
  await support.applySupportPayment(dollar.payment_provider, { id: 'paid_usd', type: 'payment', created: 160 }, { ...payment, contributionId: dollar.id, sessionId: dollar.provider_session_id, transactionId: 'pi_usd', currency: 'USD', amount: 500 });
  admin = await support.supportAdminOverview(request('admin')); assert.equal(admin.totals.length, 2);
  assert.equal(admin.totals.find(item => item.currency === 'USD').gross, 500);
  assert.equal((await support.supportAdminOverview(new Request('http://localhost/api/support/admin?currency=USD', { headers: { 'x-test-user': 'admin' } }))).totals.length, 1);
  assert.equal(database.prepare("SELECT role FROM internal_users WHERE id='member'").get().role, 'Contributeur');
  process.env.SUPPORT_MERCHANT_COUNTRY = 'MA';
  assert.ok(realPayments.supportAdapter('stripe').configurationIssues().some(issue => issue.includes('Maroc')));
  assert.ok(realPayments.supportAdapter('paypal').configurationIssues().length > 0, 'No account means no live activation');
  const raw = Buffer.from('{"id":"evt_valid"}'), secret = 'test-only', now = Date.now(), stamp = Math.floor(now / 1000);
  const signature = createHmac('sha256', secret).update(stamp + '.').update(raw).digest('hex'), header = `t=${stamp},v1=${signature}`;
  assert.equal(realPayments.verifySupportSignature(raw, header, secret, now), true);
  assert.equal(realPayments.verifySupportSignature(Buffer.from('{}'), header, secret, now), false);
  assert.equal(realPayments.verifySupportSignature(raw, header, secret, now + 301000), false);
  console.log('Support amounts, anonymity, idempotency, confirmed ledger, cancellation, refunds/replay, delayed events, consent/moderation, separate currencies, admin access, capture confirmation and signatures: PASS');
  database.close();
}
main().catch(error => { console.error(error); process.exitCode = 1; });
