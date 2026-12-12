const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { Pool } = require('pg');

const hash = value => createHash('sha256').update(value).digest('hex');
const identifier = value => '"' + value.replaceAll('"', '""') + '"';
function validateInverse(sql) {
  let quote = null, block = 0, first = true, escapes = false;
  for (let i = 0; i < sql.length; i++) {
    if (quote?.startsWith('$')) {
      if (sql.startsWith(quote, i)) { i += quote.length - 1; quote = null; }
    } else if (quote) {
      if (sql[i] === quote) { if (sql[i + 1] === quote) i++; else quote = null; }
      else if (sql[i] === '\\' && quote === "'" && escapes) i++;
    } else if (block) {
      if (sql.startsWith('/*', i)) { block++; i++; }
      else if (sql.startsWith('*/', i)) { block--; i++; }
    } else if (sql.startsWith('--', i)) {
      const newline = sql.indexOf('\n', i); i = newline < 0 ? sql.length : newline;
    } else if (sql.startsWith('/*', i)) { block++; i++; }
    else if (sql[i] === ';') first = true;
    else if (sql[i] === "'" || sql[i] === '"') { quote = sql[i]; escapes = quote === "'" && /(?:^|[^a-zA-Z0-9_$])[eE]$/.test(sql.slice(0, i)); first = false; }
    else if (sql[i] === '$') {
      const match = sql.slice(i).match(/^\$(?:[a-zA-Z_][a-zA-Z_0-9]*)?\$/);
      if (match) { quote = match[0]; i += quote.length - 1; }
    } else if (first && /[a-zA-Z]/.test(sql[i])) {
      const word = sql.slice(i).match(/^[a-zA-Z_]+/)[0].toUpperCase();
      if (['BEGIN', 'START', 'COMMIT', 'END', 'ROLLBACK', 'ABORT', 'SAVEPOINT', 'RELEASE', 'PREPARE'].includes(word)) throw new Error('Inverse must not control its transaction');
      first = false; i += word.length - 1;
    }
  }
  if (quote || block) throw new Error('Unterminated inverse SQL');
}
async function registry(client) {
  const exists = (await client.query("SELECT to_regclass('drizzle.__drizzle_migrations') AS relation")).rows[0].relation;
  if (!exists) return { exists: false, rows: [], sequence: null };
  const rows = (await client.query('SELECT id,hash,created_at::text FROM drizzle.__drizzle_migrations ORDER BY id')).rows;
  const sequence = (await client.query("SELECT pg_get_serial_sequence('drizzle.__drizzle_migrations','id') AS name")).rows[0].name;
  const state = sequence ? (await client.query(`SELECT last_value::text,is_called FROM ${sequence.split('.').map(identifier).join('.')}`)).rows[0] : null;
  return { exists: true, rows, sequence: state ? { name: sequence, ...state } : null };
}
function planRollback(before, after, directory) {
  if (!before.exists || !after.exists) throw new Error('Registry creation requires archive recovery');
  if (JSON.stringify(after.rows.slice(0, before.rows.length)) !== JSON.stringify(before.rows)) throw new Error('Migration history changed');
  const added = after.rows.slice(before.rows.length);
  if (!added.length) return [];
  const journal = JSON.parse(fs.readFileSync(path.join(directory, 'meta/_journal.json'), 'utf8')).entries;
  const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'rollback/manifest.json'), 'utf8'));
  return added.reverse().map(row => {
    const entry = journal.find(entry => String(entry.when) === String(row.created_at));
    if (!entry || !/^\d{4}_[a-z0-9_]+$/.test(entry.tag)) throw new Error('Unknown migration');
    if (hash(fs.readFileSync(path.join(directory, entry.tag + '.sql'))) !== row.hash) throw new Error('Migration checksum mismatch');
    const policy = manifest.migrations[entry.tag];
    if (policy?.strategy !== 'down' || policy.lossless !== true || !/^[a-f0-9]{64}$/.test(policy.sha256)) throw new Error('No reviewed lossless inverse');
    const sql = fs.readFileSync(path.join(directory, 'rollback', entry.tag + '.down.sql'), 'utf8');
    if (hash(sql) !== policy.sha256) throw new Error('Inverse checksum mismatch');
    validateInverse(sql);
    return { row, sql };
  });
}
async function down(client, before, directory) {
  await client.query('BEGIN');
  try {
    await client.query("SET LOCAL lock_timeout='10s'; SET LOCAL statement_timeout='120s'");
    await client.query('LOCK TABLE drizzle.__drizzle_migrations IN ACCESS EXCLUSIVE MODE');
    const plan = planRollback(before, await registry(client), directory);
    // Plan every inverse before executing any. SQL and registry changes are atomic.
    for (const migration of plan) {
      await client.query(migration.sql);
      await client.query('DELETE FROM drizzle.__drizzle_migrations WHERE id=$1 AND hash=$2', [migration.row.id, migration.row.hash]);
    }
    if (before.sequence) await client.query('SELECT setval($1::regclass,$2::bigint,$3::boolean)', [before.sequence.name, before.sequence.last_value, before.sequence.is_called]);
    if (JSON.stringify(await registry(client)) !== JSON.stringify(before)) throw new Error('Registry did not return to baseline');
    await client.query('COMMIT');
    return plan.length;
  } catch (error) { await client.query('ROLLBACK'); throw error; }
}
async function main() {
  require('@next/env').loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
  if (!process.env.DATABASE_URL) throw new Error('Database not configured');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
  const client = await pool.connect();
  try {
    const [mode, file, directory] = process.argv.slice(2);
    if (mode === 'snapshot') {
      fs.writeFileSync(file, JSON.stringify(await registry(client)), { mode: 0o600, flag: 'wx' });
    } else if (mode === 'down') {
      await down(client, JSON.parse(fs.readFileSync(file, 'utf8')), directory);
      console.log('Inverse migrations and registry restored.');
    } else if (mode === 'verify') {
      if (JSON.stringify(await registry(client)) !== fs.readFileSync(file, 'utf8')) throw new Error('Registry mismatch');
    } else throw new Error('Unknown command');
  } finally { client.release(); await pool.end(); }
}
module.exports = { registry, planRollback, down, hash, validateInverse };
if (require.main === module) main().catch(() => { console.error('Database recovery check failed; see recovery procedure.'); process.exitCode = 1; });
