const assert = require('node:assert/strict');
const { Pool } = require('pg');
const { seedReservedNicknames } = require('./seed-reserved-nicknames.cjs');
const { root } = require('./lib/load-typescript.cjs');
require('@next/env').loadEnvConfig(root, false, { info() {}, error() {} });
(async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 3000 });
  const client = await pool.connect();
  // Session-local tables shadow real tables. No application data is modified.
  const isolatedPool = { connect: async () => ({ query: (...args) => client.query(...args), release() {} }) };
  try {
    await client.query('CREATE TEMP TABLE profiles(nickname text)');
    await client.query('CREATE TEMP TABLE reserved_nicknames(nickname text,is_system boolean NOT NULL DEFAULT false)');
    await client.query('CREATE UNIQUE INDEX seed_test_unique ON reserved_nicknames(lower(trim(nickname)))');
    let result = await seedReservedNicknames(isolatedPool); assert.equal(result.added, 35);
    result = await seedReservedNicknames(isolatedPool); assert.equal(result.added, 0); assert.equal(result.unchanged, 35);
    await client.query("INSERT INTO reserved_nicknames VALUES ('CustomFixture',false)");
    await client.query("DELETE FROM reserved_nicknames WHERE nickname='Axly'");
    await client.query("UPDATE reserved_nicknames SET nickname=' aNoNyMoUs ',is_system=false WHERE nickname='Anonymous'");
    result = await seedReservedNicknames(isolatedPool, { dryRun: true }); assert.equal(result.added, 1); assert.equal(result.promoted, 1);
    assert.equal((await client.query("SELECT is_system FROM reserved_nicknames WHERE nickname=' aNoNyMoUs '")).rows[0].is_system, false);
    assert.equal((await client.query('SELECT count(*)::int AS n FROM reserved_nicknames')).rows[0].n, 35);
    result = await seedReservedNicknames(isolatedPool); assert.equal(result.added, 1); assert.equal(result.promoted, 1);
    assert.equal((await client.query('SELECT count(*)::int AS n FROM reserved_nicknames')).rows[0].n, 36);
    assert.equal((await client.query("SELECT is_system FROM reserved_nicknames WHERE nickname='CustomFixture'")).rows[0].is_system, false);
    await client.query("INSERT INTO profiles VALUES (' ADMIN ')");
    await assert.rejects(seedReservedNicknames(isolatedPool), /compte/);
    await assert.rejects(seedReservedNicknames(isolatedPool, { database: '__wrong_database__' }), /correspond/);
    console.log('PASS seed: repeatable, case/space deduplication, dry-run rollback, promotion, custom entries preserved, occupied-name rejection and database guard. Temporary tables only.');
  } finally { client.release(); await pool.end(); }
})().catch(error => { console.error(error.code ? `Seed test failed (${error.code})` : error.message); process.exitCode = 1; });
