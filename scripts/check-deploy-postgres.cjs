// Real PostgreSQL round trip in a disposable database. Optional Docker archive
// tests use only this generated database, never the configured application DB.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { Pool } = require('pg');
const { drizzle } = require('drizzle-orm/node-postgres');
const { migrate } = require('drizzle-orm/node-postgres/migrator');
const { registry, down, hash } = require('./deploy-db.cjs');
const { fingerprint } = require('./deploy-fingerprint.cjs');
require('@next/env').loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
const name = 'axly_recovery_test_' + randomBytes(12).toString('hex');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), name));
let admin, pool, created = false, checks = 0;
const check = (actual, expected) => { assert.deepEqual(actual, expected); checks++; };
const container = process.env.AXLY_DEPLOY_TEST_DOCKER_CONTAINER;
function docker(args, input) {
  assert.match(name, /^axly_recovery_test_[a-f0-9]{24}$/);
  const result = spawnSync('docker', ['exec', ...(input ? ['-i'] : []), container, ...args], { input, maxBuffer: 64 * 1024 * 1024, timeout: 120000 });
  if (result.status !== 0) throw new Error('Disposable database Docker operation failed');
  return result.stdout;
}
function dump(...options) {
  return docker(['sh', '-c', 'db="$1"; shift; exec pg_dump -U "$POSTGRES_USER" -d "$db" "$@"', 'sh', name, ...options]).toString();
}
async function main() {
  if (!process.env.DATABASE_URL) throw new Error('PostgreSQL configuration required');
  const original = new URL(process.env.DATABASE_URL), target = new URL(original);
  target.pathname = '/' + name;
  assert.notEqual(target.pathname, original.pathname);
  admin = new Pool({ connectionString: original.toString(), connectionTimeoutMillis: 5000 });
  await admin.query('CREATE DATABASE "' + name + '"'); created = true;
  pool = new Pool({ connectionString: target.toString(), connectionTimeoutMillis: 5000 });
  fs.mkdirSync(path.join(directory, 'meta')); fs.mkdirSync(path.join(directory, 'rollback'));
  const tags = ['0000_baseline', '0001_column', '0002_table'];
  const ups = ["CREATE TABLE public.records(id integer PRIMARY KEY, label text); INSERT INTO public.records VALUES(1,'retained'),(2,'also retained');",
    'ALTER TABLE public.records ADD COLUMN extra text;', 'CREATE TABLE public.new_table(id integer); INSERT INTO public.new_table VALUES(9);'];
  const downs = ['', 'ALTER TABLE public.records DROP COLUMN extra;', 'DROP TABLE public.new_table;'];
  const entries = tags.map((tag, i) => ({ tag, idx: i, when: i + 1, breakpoints: true }));
  const writeJournal = count => fs.writeFileSync(path.join(directory, 'meta/_journal.json'), JSON.stringify({ entries: entries.slice(0, count) }));
  const manifest = { version: 1, migrations: {} };
  tags.forEach((tag, i) => {
    fs.writeFileSync(path.join(directory, tag + '.sql'), ups[i]);
    if (i) {
      fs.writeFileSync(path.join(directory, 'rollback', tag + '.down.sql'), downs[i]);
      manifest.migrations[tag] = { strategy: 'down', lossless: true, sha256: hash(downs[i]) };
    }
  });
  const writeManifest = () => fs.writeFileSync(path.join(directory, 'rollback/manifest.json'), JSON.stringify(manifest));
  writeManifest(); writeJournal(1);
  await migrate(drizzle(pool), { migrationsFolder: directory });
  const baselineClient = await pool.connect();
  const before = await registry(baselineClient); baselineClient.release();
  const data = (await pool.query('SELECT * FROM public.records ORDER BY id')).rows;
  let schemaHash, dataHash, archive;
  if (container) {
    schemaHash = fingerprint(dump('--schema-only', '--create')); dataHash = fingerprint(dump('--data-only'));
    archive = docker(['sh', '-c', 'exec pg_dump -U "$POSTGRES_USER" --create -Fc -d "$1"', 'sh', name]);
    const toc = docker(['pg_restore', '--list'], archive).toString();
    assert(toc.includes(name), 'Archive must identify the disposable database'); checks++;
    docker(['pg_restore', '--file=/dev/null'], archive); checks++;
  }
  writeJournal(3);
  const apply = () => migrate(drizzle(pool), { migrationsFolder: directory });
  await apply();
  let client = await pool.connect();
  check(await down(client, before, directory), 2);
  check(await registry(client), before); client.release();
  check((await pool.query('SELECT * FROM public.records ORDER BY id')).rows, data);
  check((await pool.query("SELECT to_regclass('public.new_table') AS name")).rows[0].name, null);
  if (container) { check(fingerprint(dump('--schema-only', '--create')), schemaHash); check(fingerprint(dump('--data-only')), dataHash); }
  // Real failure after the first inverse: transaction must undo BOTH its DDL
  // and deletion of its registry entry.
  await apply();
  const bad = 'SELECT missing_inverse_function();';
  fs.writeFileSync(path.join(directory, 'rollback', tags[1] + '.down.sql'), bad);
  manifest.migrations[tags[1]].sha256 = hash(bad); writeManifest();
  client = await pool.connect();
  await assert.rejects(down(client, before, directory)); checks++;
  check((await registry(client)).rows.length, 3);
  check((await client.query("SELECT to_regclass('public.new_table') AS name")).rows[0].name, 'new_table');
  // Missing policy and mismatched inverse checksum are rejected before DDL.
  manifest.migrations[tags[1]].strategy = 'restore'; writeManifest();
  await assert.rejects(down(client, before, directory)); checks++;
  manifest.migrations[tags[1]].strategy = 'down'; manifest.migrations[tags[1]].sha256 = hash(downs[1]); writeManifest();
  await assert.rejects(down(client, before, directory)); checks++;
  client.release();
  fs.writeFileSync(path.join(directory, 'rollback', tags[1] + '.down.sql'), downs[1]);
  if (container) {
    await pool.query("UPDATE public.records SET label='changed after backup'");
    await pool.end(); pool = null;
    // Archive is known to name ONLY the disposable database. Full recreate
    // must remove the extra table, restore data, registry AND sequence state.
    docker(['sh', '-c', 'exec pg_restore -U "$POSTGRES_USER" --clean --if-exists --create --exit-on-error -d postgres'], archive);
    pool = new Pool({ connectionString: target.toString(), connectionTimeoutMillis: 5000 });
    check((await pool.query('SELECT * FROM public.records ORDER BY id')).rows, data);
    check((await pool.query("SELECT to_regclass('public.new_table') AS name")).rows[0].name, null);
    client = await pool.connect(); check(await registry(client), before); client.release();
    check(fingerprint(dump('--schema-only', '--create')), schemaHash); check(fingerprint(dump('--data-only')), dataHash);
  } else {
    client = await pool.connect(); await down(client, before, directory); client.release();
  }
  await apply();
  check((await pool.query('SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations')).rows[0].n, 3);
  check((await pool.query("SELECT to_regclass('public.new_table') AS name")).rows[0].name, 'new_table');
  console.log('PASS isolated PostgreSQL recovery: ' + checks + ' checks; full archive restore ' + (container ? 'verified' : 'not requested') + '.');
}
main().catch(error => { console.error('Recovery test failed:', error.code === 'ERR_ASSERTION' ? error.stack : error.code || error.message); process.exitCode = 1; }).finally(async () => {
  if (pool) await pool.end();
  if (created && /^axly_recovery_test_[a-f0-9]{24}$/.test(name)) await admin.query('DROP DATABASE "' + name + '" WITH (FORCE)');
  if (admin) await admin.end();
  fs.rmSync(directory, { recursive: true, force: true });
});
