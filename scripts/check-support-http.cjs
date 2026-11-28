const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { randomBytes, createHash } = require('node:crypto');
const { writeFileSync } = require('node:fs');
const base = process.env.TEST_URL || 'http://localhost:3101';
async function main() {
  assert.equal(process.env.SQLITE_PATH, '.tools/integration.sqlite');
  assert.equal((await fetch(base + '/api/auth/register')).headers.get('x-axly-integration'), '1');
  const db = new DatabaseSync(process.env.SQLITE_PATH);
  function session(role) {
    const user = db.prepare('SELECT id FROM internal_users WHERE role=? LIMIT 1').get(role);
    assert.ok(user, 'Run check-local.cjs first');
    const token = randomBytes(32).toString('base64url');
    db.prepare('INSERT INTO internal_sessions (token_hash,user_id,expires_at) VALUES (?,?,?)').run(createHash('sha256').update(token).digest('hex'), user.id, new Date(Date.now() + 3600000).toISOString());
    return 'app_session=' + token;
  }
  const adminCookie = session('Administrateur'), memberCookie = session('Contributeur');
  async function call(path, { expected = 200, cookie, body, method = body ? 'POST' : 'GET', headers = {} } = {}) {
    const response = await fetch(base + path, { method, redirect: 'manual', headers: { Origin: base, ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
    const text = await response.text(); let data; try { data = JSON.parse(text); } catch { data = {}; }
    assert.equal(response.status, expected, path + ' ' + text.slice(0, 200)); return data;
  }
  const top = await call('/api/top');
  await call('/support');
  const publicConfig = await call('/api/support'); assert.equal(publicConfig.available, false);
  assert.deepEqual(publicConfig.suggestedAmounts, [200, 500, 1000]);
  await call('/api/support/checkout', { expected: 503, body: { amount: 200, currency: 'EUR', receiptToken: randomBytes(32).toString('hex') } });
  await call('/api/support/admin', { expected: 401 });
  await call('/api/support/admin', { cookie: memberCookie, expected: 403 });
  await call('/contributions', { expected: 307 });
  await call('/contributions', { cookie: memberCookie, expected: 404 });
  const admin = await call('/api/support/admin', { cookie: adminCookie });
  assert.equal(admin.contributions.length, 0); assert.equal(admin.checkoutAvailable, false);
  await call('/contributions', { cookie: adminCookie });
  await call('/api/support/admin', { cookie: adminCookie, method: 'PATCH', body: { action: 'settings', ...admin.settings, enabled: true }, expected: 409 });
  await call('/api/support/admin', { cookie: adminCookie, method: 'PATCH', body: { action: 'settings', ...admin.settings, enabled: false } });
  await call('/api/support/receipt', { headers: { Authorization: 'Bearer ' + randomBytes(32).toString('hex') }, expected: 404 });
  await call('/api/support/webhooks/stripe', { body: { id: 'forged' }, expected: 400 });
  await call('/api/support/webhooks/paypal', { body: { id: 'forged' }, expected: 400 });
  const external = await fetch(base + '/api/support/checkout', { method: 'POST', headers: { Origin: 'https://untrusted.invalid', 'Content-Type': 'application/json' }, body: '{}' }); assert.equal(external.status, 403);
  assert.deepEqual(await call('/api/top'), top);
  assert.equal(db.prepare('SELECT count(*) AS n FROM support_contributions').get().n, 0);
  db.close(); writeFileSync('.tools/support-http-test-state.json', JSON.stringify({ base, adminCookie, memberCookie }));
  console.log('Support public pages, admin authorization, disabled checkout, merchant eligibility gate, receipt privacy, forged webhooks, CSRF and unchanged Community podium: PASS');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
