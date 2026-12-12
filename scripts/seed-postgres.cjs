// Execute the application's existing demo seed against PostgreSQL in one transaction.
// Loads the shared .env; inherited environment variables keep priority.
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { Pool } = require('pg');
const ts = require('typescript');
const root = path.resolve(__dirname, '..'), modules = new Map();
function load(file) {
  if (modules.has(file)) return modules.get(file).exports;
  const mod = { exports: {} }; modules.set(file, mod);
  const localRequire = createRequire(file);
  const requireSource = name => {
    let target = name.startsWith('@/') ? path.join(root, name.slice(2)) : name.startsWith('.') ? path.resolve(path.dirname(file), name) : null;
    if (target && fs.existsSync(target + '.ts')) return load(target + '.ts');
    if (target && fs.existsSync(path.join(target, 'index.ts'))) return load(path.join(target, 'index.ts'));
    return localRequire(name);
  };
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  new Function('require', 'module', 'exports', '__filename', '__dirname', code)(requireSource, mod, mod.exports, file, path.dirname(file));
  return mod.exports;
}
async function main() {
  require('@next/env').loadEnvConfig(root, true, { info() {}, error() {} });
  if (process.env.DB_PROVIDER !== 'postgres' || !process.env.DATABASE_URL) throw new Error('Set DB_PROVIDER=postgres and DATABASE_URL before seeding.');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(719338201)");
    global.__pgPool = client;
    await load(path.join(root, 'lib/seed.ts')).ensureSeeded();
    await load(path.join(root, 'lib/ai-models.ts')).ensureAiModels();
    const result = await client.query('SELECT (SELECT count(*)::int FROM prompts) AS prompts,(SELECT count(*)::int FROM categories) AS categories,(SELECT count(*)::int FROM profiles) AS profiles,(SELECT count(*)::int FROM reviews) AS reviews,(SELECT count(*)::int FROM comments) AS comments,(SELECT count(*)::int FROM badge_definitions) AS badges');
    await client.query('COMMIT');
    console.log(JSON.stringify({ seeded: true, ...result.rows[0] }));
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { delete global.__pgPool; client.release(); await pool.end(); }
}
main().catch(error => { console.error('PostgreSQL seed failed:', error.code ?? error.cause?.code ?? 'SEED_ERROR'); process.exitCode = 1; });
