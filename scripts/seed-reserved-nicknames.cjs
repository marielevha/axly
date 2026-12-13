const path = require('node:path');
const { parseArgs } = require('node:util');
const { load, root } = require('./lib/load-typescript.cjs');
const { SYSTEM_RESERVED_NICKNAMES } = load(path.join(root, 'lib/reserved-nicknames.ts'));

async function seedReservedNicknames(pool, { dryRun = false, database } = {}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (database) {
      const actual = (await client.query('SELECT current_database() AS name')).rows[0].name;
      if (actual !== database) throw new Error('La base connectee ne correspond pas a --database. Aucune modification.');
    }
    // Shared with the database guards: a concurrent profile update cannot claim a reserved name.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('axly:nickname-policy'))");
    const match = 'lower(trim(nickname)) IN (SELECT lower(trim(value)) FROM unnest($1::text[]) AS value)';
    const conflicts = await client.query(`SELECT count(*)::int AS n FROM profiles WHERE ${match}`, [SYSTEM_RESERVED_NICKNAMES]);
    if (conflicts.rows[0].n > 0) throw new Error(`${conflicts.rows[0].n} compte(s) utilise(nt) un pseudo a reserver. Aucune modification effectuee.`);
    const before = await client.query(`SELECT count(*)::int AS total, count(*) FILTER (WHERE is_system=true)::int AS protected FROM reserved_nicknames WHERE ${match}`, [SYSTEM_RESERVED_NICKNAMES]);
    const added = SYSTEM_RESERVED_NICKNAMES.length - before.rows[0].total;
    const promoted = before.rows[0].total - before.rows[0].protected;
    for (const nickname of SYSTEM_RESERVED_NICKNAMES) {
      await client.query(`INSERT INTO reserved_nicknames(nickname,is_system) VALUES ($1,true)
        ON CONFLICT (lower(trim(nickname))) DO UPDATE SET is_system=true
        WHERE reserved_nicknames.is_system=false`, [nickname]);
    }
    await client.query(dryRun ? 'ROLLBACK' : 'COMMIT');
    return { total: SYSTEM_RESERVED_NICKNAMES.length, added, promoted, unchanged: before.rows[0].protected, dryRun };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

async function main() {
  const { values } = parseArgs({ options: { 'dry-run': { type: 'boolean' }, database: { type: 'string' }, help: { type: 'boolean' } } });
  if (values.help) {
    console.log('npm run nicknames:seed -- [--database axly] [--dry-run]\nUtilise DATABASE_URL du fichier .env ou de l’environnement. PostgreSQL uniquement.\nNecessite les migrations. Complete les noms systeme sans doublon et conserve les reservations personnalisees.\n--database verifie le nom de la base avant modification. --dry-run annule toutes les ecritures.');
    return;
  }
  require('@next/env').loadEnvConfig(root, false, { info() {}, error() {} });
  if (!process.env.DATABASE_URL || !['postgres:', 'postgresql:'].includes(new URL(process.env.DATABASE_URL).protocol)) throw new Error('Configurer DATABASE_URL pour PostgreSQL.');
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000, statement_timeout: 15000, idle_in_transaction_session_timeout: 30000 });
  try {
    const result = await seedReservedNicknames(pool, { dryRun: values['dry-run'], database: values.database });
    console.log(`${result.dryRun ? 'Simulation : ' : ''}${result.added} ajoute(s), ${result.promoted} protege(s), ${result.unchanged} deja present(s). ${result.total} noms systeme. Reservations personnalisees conservees.`);
  } finally { await pool.end(); }
}

module.exports = { seedReservedNicknames };
if (require.main === module) main().catch(error => {
  console.error(error.code ? `Initialisation impossible (${error.code}). Verifiez PostgreSQL et executez les migrations avant de reessayer.` : error.message);
  process.exitCode = 1;
});
