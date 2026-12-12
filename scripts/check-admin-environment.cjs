const assert = require('node:assert/strict');
const path = require('node:path');
const { load, root } = require('./lib/load-typescript.cjs');
const { environmentSummary } = load(path.join(root, 'lib/admin-environment.ts'));
const privateValue = 'sensitive-fixture-do-not-expose';
const names = environmentSummary({}).filter(row => row.secret).map(row => row.name);
const env = Object.fromEntries(names.map(name => [name, privateValue]));
Object.assign(env, { NODE_ENV: 'production', NEXT_PUBLIC_APP_URL: 'https://axly-prompt.com', AXLY_COMMUNITY_ONLY: 'true', UNKNOWN_PRIVATE_SETTING: privateValue });
let rows = environmentSummary(env);
assert(!JSON.stringify(rows).includes(privateValue));
assert(!rows.some(row => row.name === 'UNKNOWN_PRIVATE_SETTING'));
for (const row of rows.filter(row => row.secret)) {
  assert.equal(row.value, null);
  assert.equal(row.configured, true);
}
assert.equal(rows.find(row => row.name === 'NEXT_PUBLIC_APP_URL').value, 'https://axly-prompt.com');
assert.equal(rows.find(row => row.name === 'AXLY_COMMUNITY_ONLY').value, 'true');
for (const url of ['https://user:password@example.com', 'https://example.com?token=secret', 'https://example.com#secret', 'not-a-url']) {
  assert.equal(environmentSummary({ NEXT_PUBLIC_APP_URL: url }).find(row => row.name === 'NEXT_PUBLIC_APP_URL').value, null);
}
assert.equal(environmentSummary({ NODE_ENV: privateValue }).find(row => row.name === 'NODE_ENV').value, null);
console.log('PASS admin environment: explicit allowlist, credentials withheld, URL secrets rejected and safe defaults.');
