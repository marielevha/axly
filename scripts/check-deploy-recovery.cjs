const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { fingerprint } = require('./deploy-fingerprint.cjs');
const { change, discover } = require('./deploy-gate.cjs');
const { planRollback, hash, validateInverse } = require('./deploy-db.cjs');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'axly-recovery-'));
let checks = 0;
const check = (a, b) => { assert.deepEqual(a, b); checks++; };
async function main() {
  assert.throws(() => validateInverse('ALTER TABLE a DROP COLUMN b; /* comment */ COMMIT;')); checks++;
  assert.throws(() => validateInverse('-- ignore\nROLLBACK;')); checks++;
  validateInverse("DO $body$ BEGIN PERFORM 1; END $body$; SELECT 'COMMIT;';"); checks++;
  const schema = '-- Name: a; Type: TABLE; Schema: public; Owner: axly\nCREATE TABLE public.a(id int);\n';
  const other = '-- Name: b; Type: TABLE; Schema: public; Owner: axly\nCREATE TABLE public.b(id int);\n';
  check(fingerprint(schema + other), fingerprint(other + schema));
  check(fingerprint('\\restrict abc\n' + schema + '\\unrestrict abc\n'), fingerprint(schema));
  assert.notEqual(fingerprint(schema), fingerprint(schema + other)); checks++;
  const data = '-- Data for Name: a; Type: TABLE DATA; Schema: public; Owner: axly\nCOPY public.a(id) FROM stdin;\n1\n2\n\\.\n';
  check(fingerprint(data), fingerprint(data.replace('1\n2', '2\n1')));
  assert.notEqual(fingerprint(data), fingerprint(data.replace('1\n2', '1\n1\n2'))); checks++;
  const fn = '-- Name: f; Type: FUNCTION; Schema: public; Owner: axly\nCREATE FUNCTION public.f() RETURNS text AS $body$\nBEGIN\nRETURN \'hello\n\n-- literal\nworld\';\nEND\n$body$ LANGUAGE plpgsql;';
  assert.notEqual(fingerprint(fn), fingerprint(fn.replace('-- literal', '-- changed'))); checks++;
  assert.notEqual(fingerprint(fn), fingerprint(fn.replace('hello\n\n', 'hello\n'))); checks++;
  assert.notEqual(fingerprint(fn), fingerprint(fn.replace('hello\n\n', 'hello\r\n\n'))); checks++;
  const servers = { axly: { listen: [':443'], routes: [{ match: [{ host: ['axly.example'] }], handle: [{ handler: 'reverse_proxy', upstreams: [{ dial: '127.0.0.1:3100' }] }] }] }, other: { listen: [':8443'], routes: [{ match: [{ host: ['other.example'] }], handle: [{ handler: 'static_response', body: 'other' }] }] } };
  check(discover(servers, ['127.0.0.1:3100']), ['axly.example']);
  assert.throws(() => discover({ server: { routes: [{ match: [{ host: ['axly.example'] }, { method: ['POST'] }], handle: [{ handler: 'reverse_proxy', upstreams: [{ dial: '127.0.0.1:3100' }] }] }] } }, ['127.0.0.1:3100'])); checks++;
  let config = structuredClone(servers), revision = 1, conflict = true;
  // Caddy serializes keys in a different order; assert must compare objects.
  const reorder = value => Array.isArray(value) ? value.map(reorder) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, reorder(value[key])])) : value;
  const fake = async (_url, request = {}) => {
    if (!request.method) return new Response(JSON.stringify(reorder(config)), { headers: { etag: '"' + revision + '"' } });
    if (conflict) { conflict = false; revision++; return new Response('', { status: 412 }); }
    assert.equal(request.headers['If-Match'], '"' + revision + '"');
    config = JSON.parse(request.body); revision++;
    return new Response('', { status: 200 });
  };
  const state = path.join(directory, 'maintenance.json');
  await change('on', state, 'http://127.0.0.1:3100/login', fake);
  check(config.axly.routes[0].handle[0].status_code, 503);
  check(config.other, servers.other);
  await change('assert', state, 'http://127.0.0.1:3100/login', fake); checks++;
  await assert.rejects(change('on', path.join(directory, 'duplicate.json'), 'http://127.0.0.1:3100/login', fake)); checks++;
  config.other.routes.push({ handle: [{ handler: 'static_response', body: 'concurrent unrelated change' }] }); revision++;
  await change('off', state, 'http://127.0.0.1:3100/login', fake);
  check(config.axly.routes, servers.axly.routes);
  check(config.other.routes.length, 2);
  await assert.rejects(change('assert', state, 'http://127.0.0.1:3100/login', fake)); checks++;
  await assert.rejects(change('on', state, 'http://0.0.0.0:3100/login', fake)); checks++;
  fs.mkdirSync(path.join(directory, 'meta')); fs.mkdirSync(path.join(directory, 'rollback'));
  const tag = '9999_test', up = 'ALTER TABLE a ADD COLUMN b text;', sql = 'ALTER TABLE a DROP COLUMN b;';
  fs.writeFileSync(path.join(directory, tag + '.sql'), up);
  fs.writeFileSync(path.join(directory, 'rollback', tag + '.down.sql'), sql);
  fs.writeFileSync(path.join(directory, 'meta/_journal.json'), JSON.stringify({ entries: [{ tag, when: 99 }] }));
  const manifest = { migrations: { [tag]: { strategy: 'down', lossless: true, sha256: hash(sql) } } };
  fs.writeFileSync(path.join(directory, 'rollback/manifest.json'), JSON.stringify(manifest));
  const before = { exists: true, rows: [{ id: 1, hash: 'baseline', created_at: '1' }] };
  const after = { exists: true, rows: [...before.rows, { id: 2, hash: hash(up), created_at: '99' }] };
  check(planRollback(before, after, directory)[0].sql, sql);
  fs.writeFileSync(path.join(directory, 'rollback', tag + '.down.sql'), 'SELECT 1;');
  assert.throws(() => planRollback(before, after, directory)); checks++;
  manifest.migrations[tag].strategy = 'restore';
  fs.writeFileSync(path.join(directory, 'rollback/manifest.json'), JSON.stringify(manifest));
  assert.throws(() => planRollback(before, after, directory)); checks++;
  assert.throws(() => planRollback(before, { exists: true, rows: [] }, directory)); checks++;
  for (const paused of [true, false]) {
    let delivered = 0, heartbeat = 0, ended = false;
    const output = [];
    const pool = { query: async () => { heartbeat++; }, end: async () => { ended = true; } };
    const loader = { root: '/test', load(file) {
      if (file.endsWith('mail-queue.ts')) return { processMailQueue: async () => { delivered++; return { processed: 1 }; } };
      if (file.endsWith('db.ts')) return { getIdentityPool: () => pool };
      return { ensureMailSchema: async () => {} };
    } };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'mail-worker.cjs'), 'utf8'), {
      require(name) {
        if (name === 'node:path') return path;
        if (name === 'node:fs') return { existsSync: () => paused };
        if (name === '@next/env') return { loadEnvConfig() {} };
        return loader;
      }, process: { argv: ['node', 'worker', '--once'], env: {}, on() {} }, console: { log: value => output.push(value), error: value => { throw new Error(value); } }, setTimeout
    });
    await new Promise(resolve => setImmediate(resolve));
    check(delivered, paused ? 0 : 1); check(heartbeat, paused ? 1 : 0); check(ended, true);
    if (paused) check(JSON.parse(output[0]).maintenance, true);
  }
  console.log('PASS recovery components: ' + checks + ' checks; no real services used.');
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => fs.rmSync(directory, { recursive: true, force: true }));
