// Read-only deployment checks. Never print credentials or database errors.
require('@next/env').loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
const { Pool } = require('pg');
const [mode, workerExpected] = process.argv.slice(2);
const pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000, query_timeout: 5000 });
(async () => {
  if (!process.env.DATABASE_URL) throw new Error('Missing database configuration');
  if (mode === 'database-name') {
    console.log((await pool.query('SELECT current_database() AS name')).rows[0].name);
  } else if (mode === 'database-identity') {
    console.log((await pool.query("SELECT current_database() || chr(124) || oid::text || chr(124) || extract(epoch from pg_postmaster_start_time())::text AS identity FROM pg_database WHERE datname=current_database()" )).rows[0].identity);
  } else if (mode === 'health-port') {
    const url = new URL(workerExpected);
    if (url.protocol !== 'http:' || !['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)) throw new Error('Loopback health URL required');
    console.log(url.port || '80');
  } else if (mode === 'health') {
    await pool.query('SELECT 1');
    if (process.env.AXLY_COMMUNITY_ONLY !== 'true') {
      const scoped = process.env.WORKSPACE_DATABASE_URL ? new Pool({connectionString:process.env.WORKSPACE_DATABASE_URL,connectionTimeoutMillis:5000,query_timeout:5000}) : pool;
      try {
        const role = (await scoped.query('SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user')).rows[0];
        if (!role || role.rolsuper || role.rolbypassrls) throw new Error('Teams requires an RLS-enforcing PostgreSQL runtime role');
        const sql="SELECT current_database() || '|' || oid::text || '|' || extract(epoch from pg_postmaster_start_time())::text AS identity FROM pg_database WHERE datname=current_database()";
        const [identity,content]=await Promise.all([pool.query(sql),scoped.query(sql)]);
        if(identity.rows[0]?.identity!==content.rows[0]?.identity)throw new Error('Teams connection points to another database');
      } finally { if (scoped !== pool) await scoped.end(); }
    }
    if (workerExpected === '1') {
      const result = await pool.query("SELECT heartbeat_at FROM internal_mail_worker_state WHERE id='worker'");
      const heartbeat = Date.parse(result.rows[0]?.heartbeat_at);
      if (!Number.isFinite(heartbeat) || heartbeat < Number(process.argv[4] || 0) || Date.now() - heartbeat > 60000 || heartbeat > Date.now() + 5000) throw new Error('Worker heartbeat unavailable');
    }
  } else throw new Error('Unknown check');
})().catch(() => { console.error('Deployment database/worker check failed.'); process.exitCode = 1; }).finally(() => pool.end());
