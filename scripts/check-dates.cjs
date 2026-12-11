const assert = require('node:assert/strict');
const path = require('node:path');
const { load, root } = require('./lib/load-typescript.cjs');
const { dateToIso } = load(path.join(root, 'lib/dates.ts'));
for (const value of [
  '2026-12-01 12:34:56.123456+00',
  '2026-12-01 12:34:56.123456+00:00',
  '2026-12-01T12:34:56.123Z',
  new Date('2026-12-01T12:34:56.123Z'),
]) assert.equal(dateToIso(value), '2026-12-01T12:34:56.123Z');
assert.equal(dateToIso('2026-12-01 13:34:56+01'), '2026-12-01T12:34:56.000Z');
assert.equal(dateToIso('2026-12-01 18:04:56+0530'), '2026-12-01T12:34:56.000Z');
for (const value of [null, undefined, '', 'invalid', new Date(NaN)]) {
  assert.equal(dateToIso(value), null);
}
console.log('PASS timestamp normalization: PostgreSQL offsets, microseconds, ISO, Date and invalid values.');
