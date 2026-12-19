const assert = require('node:assert/strict');
const path = require('node:path');
const {load,root} = require('./lib/load-typescript.cjs');
const {creemCheckoutUrl} = load(path.join(root,'lib/creem-checkout-url.ts'));

for (const host of ['creem.io','www.creem.io']) {
  for (const mode of ['test','live']) {
    const prefix = mode === 'test' ? '/test' : '';
    for (const session of ['ch_fixture','prod_fixture/ch_fixture','chk_fixture']) {
      const result = creemCheckoutUrl(`https://${host}${prefix}/checkout/${session}`,mode,'dark','fr');
      const url = new URL(result.url);
      assert.equal(url.searchParams.get('theme'),'dark');
      assert.equal(url.searchParams.get('locale'),'fr');
      assert.equal(result.checkoutId,session.split('/').at(-1));
    }
  }
}
for (const raw of [
  'http://creem.io/test/checkout/ch_fixture',
  'https://creem.io.attacker.test/test/checkout/ch_fixture',
  'https://attacker.test/test/checkout/ch_fixture',
  'https://user:password@creem.io/test/checkout/ch_fixture',
  'https://creem.io:444/test/checkout/ch_fixture',
  'https://creem.io/checkout/ch_fixture',
  'https://creem.io/test/checkout/',
  'https://creem.io/test/checkout/ch_fixture/extra',
  'https://creem.io/test/checkout/ch_fixture%2Fextra',
  'javascript:alert(1)',
]) assert.throws(()=>creemCheckoutUrl(raw,'test','light','en'),undefined,raw);
assert.throws(()=>creemCheckoutUrl('https://creem.io/test/checkout/ch_fixture','live','light','en'));
console.log('PASS embedded checkout URLs: valid sessions, locale/theme, exact HTTPS origins and environment isolation.');
