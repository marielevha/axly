const assert = require('node:assert/strict');
const path = require('node:path');
const secret = 'resend-live-key-0123456789', dbPassword = 'db-password-for-tests';
process.env.RESEND_API_KEY = secret;
process.env.DATABASE_URL = `postgresql://axly:${dbPassword}@127.0.0.1:5433/axly`;
delete process.env.AXLY_LOG_LEVEL;
const { load, root } = require('./lib/load-typescript.cjs');
const { logger, errorFields, requestFields, sanitizePath, sanitizeUrl, REQUEST_ID_HEADER } = load(path.join(root, 'lib/logger.ts'));

const lines = [];
const original = { log: console.log, error: console.error };
console.log = line => lines.push({ stream: 'out', line });
console.error = line => lines.push({ stream: 'err', line });
try {
  logger.info('test.info', { userId: 'u1', password: 'hunter2', token: 'abc', apiKey: 'k', nested: { authorization: 'Bearer abcdefghijkl', ok: true }, hadSession: false });
  logger.error('test.error', { error: new Error(`connect failed ${process.env.DATABASE_URL} key=${secret}`) });
  logger.debug('test.debug_hidden');
  process.env.AXLY_LOG_LEVEL = 'warn';
  logger.info('test.info_hidden');
  logger.warn('test.warn_visible', { message: `see https://user:pass@example.test/x and ${dbPassword}` });
  delete process.env.AXLY_LOG_LEVEL;
} finally { console.log = original.log; console.error = original.error; }

assert.equal(lines.length, 3, 'debug and below-threshold entries are dropped');
const [info, error, warn] = lines.map(entry => ({ ...entry, json: JSON.parse(entry.line) }));
assert.equal(info.stream, 'out'); assert.equal(error.stream, 'err'); assert.equal(warn.stream, 'err');
for (const entry of [info, error, warn]) {
  assert.equal(entry.json.service, 'axly'); assert.match(entry.json.ts, /^\d{4}-\d\d-\d\dT/);
  assert(!entry.line.includes('\n'), 'one line per entry');
  for (const value of [secret, dbPassword, 'hunter2', 'abcdefghijkl', 'user:pass']) assert(!entry.line.includes(value), `${entry.json.event} leaks ${value}`);
}
assert.equal(info.json.level, 'info'); assert.equal(info.json.event, 'test.info'); assert.equal(info.json.userId, 'u1');
assert.equal(info.json.password, '[REDACTED]'); assert.equal(info.json.token, '[REDACTED]'); assert.equal(info.json.apiKey, '[REDACTED]');
assert.equal(info.json.nested.authorization, '[REDACTED]'); assert.equal(info.json.nested.ok, true); assert.equal(info.json.hadSession, false);
assert.equal(error.json.error.name, 'Error'); assert(error.json.error.stack.includes('[REDACTED]')); assert(error.json.error.message.includes('[REDACTED]'));
assert.equal(warn.json.event, 'test.warn_visible');

assert.equal(sanitizePath('/invite/secret-invite-token?x=1'), '/invite/[REDACTED]');
assert.equal(sanitizePath('/api/invitations/abc123/accept'), '/api/invitations/[REDACTED]/accept');
assert.equal(sanitizePath('/reset-password?token=abc'), '/reset-password');
assert.equal(sanitizeUrl('/oauth/authorize?client_id=c1&code=xyz&state=s1&scope=read'), '/oauth/authorize?client_id=c1&code=[REDACTED]&state=[REDACTED]&scope=read');
const fields = requestFields(new Request('https://axly.test/verify-email?token=abc', { headers: { [REQUEST_ID_HEADER]: 'req-1', 'x-forwarded-for': '203.0.113.7, 10.0.0.1' } }));
assert.deepEqual(fields, { requestId: 'req-1', method: 'GET', path: '/verify-email', ip: '203.0.113.7' });
assert.deepEqual(requestFields({ path: '/api/x?code=1', method: 'POST', headers: { 'x-forwarded-for': 'not an ip' } }), { requestId: undefined, method: 'POST', path: '/api/x', ip: undefined });
const cause = new Error('outer', { cause: new Error('inner') });
assert.equal(errorFields(cause).cause.message, 'inner');
assert.equal(errorFields('plain').name, 'NonError');
const circular = { a: 1 }; circular.self = circular;
const captured = [];
console.log = line => captured.push(line);
try { logger.info('test.circular', { circular }); } finally { console.log = original.log; }
assert.equal(JSON.parse(captured[0]).circular.self, '[Circular]');
console.log('PASS logger: JSON lines, levels and threshold, stdout/stderr split, secret/key/URL/token redaction, request context, error causes, circular values.');
{
  const journald = [];
  process.env.JOURNAL_STREAM = '8:1234';
  console.error = line => journald.push(line);
  try { logger.error('test.journald'); } finally { console.error = original.error; delete process.env.JOURNAL_STREAM; }
  assert(journald[0].startsWith('<3>{'), 'journald priority prefix');
  assert.equal(JSON.parse(journald[0].slice(3)).event, 'test.journald');
  console.log('PASS logger: journald priority prefix under systemd.');
}
