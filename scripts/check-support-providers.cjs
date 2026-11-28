const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const ts = require('typescript');
const cache = new Map();
function load(name) {
  if (!name.startsWith('@/')) return require(name);
  if (cache.has(name)) return cache.get(name).exports;
  const module = { exports: {} }; cache.set(name, module);
  const output = ts.transpileModule(readFileSync(name.slice(2) + '.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'module', 'exports', output)(load, module, module.exports); return module.exports;
}
async function main() {
  const { supportAdapter } = load('@/lib/support-payment');
  Object.assign(process.env, { NEXT_PUBLIC_APP_URL: 'https://axly.example.invalid', SUPPORT_MERCHANT_COUNTRY: 'MA', SUPPORT_PAYPAL_MODE: 'sandbox', SUPPORT_PAYPAL_CLIENT_ID: 'unit-only', SUPPORT_PAYPAL_CLIENT_SECRET: 'unit-only', SUPPORT_PAYPAL_WEBHOOK_ID: 'unit-only', SUPPORT_PAYPAL_ELIGIBILITY_CONFIRMED: 'true' });
  const requests = [];
  let signatureStatus = 'SUCCESS';
  global.fetch = async (url, options = {}) => {
    requests.push({ url: String(url), ...options });
    let result;
    if (String(url).endsWith('/v1/oauth2/token')) result = { access_token: 'unit-only' };
    else if (String(url).endsWith('/verify-webhook-signature')) result = { verification_status: signatureStatus };
    else if (String(url).endsWith('/v2/checkout/orders') && options.method === 'POST') result = { id: 'ORDERTEST', links: [{ rel: 'payer-action', href: 'https://www.sandbox.paypal.com/checkoutnow?token=ORDERTEST' }] };
    else if (String(url).endsWith('/v2/checkout/orders/ORDERTEST')) result = { id: 'ORDERTEST', intent: 'CAPTURE', status: 'APPROVED', purchase_units: [{ custom_id: 'unit-contribution' }] };
    else if (String(url).endsWith('/capture')) result = { status: 'COMPLETED' };
    else if (String(url).endsWith('/v2/payments/captures/CAPTURETEST')) result = { id: 'CAPTURETEST', custom_id: 'unit-contribution', status: 'COMPLETED', amount: { value: '2.00', currency_code: 'EUR' }, supplementary_data: { related_ids: { order_id: 'ORDERTEST' } } };
    else if (String(url).endsWith('/v2/payments/refunds/REFUNDTEST')) result = { id: 'REFUNDTEST', status: 'COMPLETED', amount: { value: '0.50', currency_code: 'EUR' }, links: [{ rel: 'up', href: 'https://api-m.sandbox.paypal.com/v2/payments/captures/CAPTURETEST' }] };
    else throw new Error('Unexpected outbound request: ' + url);
    return { ok: true, json: async () => result };
  };
  const paypal = supportAdapter('paypal'); assert.deepEqual(paypal.configurationIssues(), []);
  const checkout = await paypal.checkout({ id: 'unit-contribution', amount: 200, currency: 'EUR', receiptToken: 'a'.repeat(64) });
  assert.equal(checkout.id, 'ORDERTEST');
  const orderRequest = requests.find(item => item.url.endsWith('/v2/checkout/orders'));
  const order = JSON.parse(orderRequest.body); assert.equal(order.intent, 'CAPTURE'); assert.equal(order.purchase_units[0].amount.value, '2.00'); assert.ok(!('subscription' in order));
  await paypal.capture('ORDERTEST', 'unit-contribution');
  const headers = { 'paypal-transmission-time': new Date().toISOString(), 'paypal-auth-algo': 'SHA256withRSA', 'paypal-cert-url': 'https://api.paypal.com/cert', 'paypal-transmission-id': 'unit-transmission', 'paypal-transmission-sig': 'unit-signature' };
  const req = new Request('https://axly.example.invalid', { headers });
  assert.equal(await paypal.verify(Buffer.from('{}'), req), true);
  signatureStatus = 'FAILURE'; assert.equal(await paypal.verify(Buffer.from('{}'), req), false);
  assert.equal(await paypal.verify(Buffer.from('{}'), new Request('https://axly.example.invalid')), false);
  const confirmed = await paypal.resolve({ event_type: 'PAYMENT.CAPTURE.COMPLETED', resource: { id: 'CAPTURETEST' } });
  assert.equal(confirmed.paid, true); assert.equal(confirmed.amount, 200); assert.equal(confirmed.sessionId, 'ORDERTEST');
  const refunded = await paypal.resolve({ event_type: 'PAYMENT.CAPTURE.REFUNDED', resource: { id: 'REFUNDTEST' } });
  assert.equal(refunded.refund.amount, 50); assert.equal(refunded.refund.id, 'REFUNDTEST');
  assert.ok(supportAdapter('stripe').configurationIssues().some(issue => issue.includes('Maroc')));
  console.log('PayPal one-time orders, server capture, remote signature verification, authoritative payment/refund reads and Morocco Stripe restriction: PASS (mock API, no network)');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
