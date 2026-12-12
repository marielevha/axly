const path = require('node:path');
const fs = require('node:fs');
const DEPLOY_PAUSE_PROTOCOL = 1;
const { load, root } = require('./lib/load-typescript.cjs');
require('@next/env').loadEnvConfig(root, process.env.NODE_ENV === 'development', { info() {}, error() {} });
const { processMailQueue } = load(path.join(root, 'lib/mail-queue.ts'));
const { getIdentityPool } = load(path.join(root, 'lib/db.ts'));
const { ensureMailSchema } = load(path.join(root, 'lib/mail-schema.ts'));
let stopped = false;
process.on('SIGINT', () => { stopped = true; });
process.on('SIGTERM', () => { stopped = true; });
const once = process.argv.includes('--once');
(async () => {
  do {
    // Also protects against an external service restart while deployment is
    // holding a database snapshot. Do not claim, expire or deliver any mail.
    if (DEPLOY_PAUSE_PROTOCOL && fs.existsSync(path.join(root, '.data', 'deploy-maintenance'))) {
      try {
        await ensureMailSchema();
        await getIdentityPool().query("INSERT INTO internal_mail_worker_state (id,heartbeat_at) VALUES ('worker',$1) ON CONFLICT(id) DO UPDATE SET heartbeat_at=excluded.heartbeat_at", [new Date().toISOString()]);
      } catch { console.error('Paused mail worker heartbeat unavailable.'); if (once) process.exitCode = 1; }
      if (once) { console.log(JSON.stringify({ processed: 0, maintenance: true })); break; }
      await new Promise(resolve => setTimeout(resolve, 1000));
      continue;
    }
    try { const result = await processMailQueue(once ? 10 : 5); if (once) console.log(JSON.stringify(result)); }
    catch { console.error('Mail worker unavailable. Check PostgreSQL and mail configuration.'); if (once) process.exitCode = 1; }
    if (!once && !stopped) await new Promise(resolve => setTimeout(resolve, 5000));
  } while (!once && !stopped);
  await getIdentityPool().end();
})().catch(() => { console.error('Mail worker stopped.'); process.exitCode = 1; });
