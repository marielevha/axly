const path = require('node:path');
const { load, root } = require('./lib/load-typescript.cjs');
require('@next/env').loadEnvConfig(root, process.env.NODE_ENV === 'development', { info() {}, error() {} });
const { processMailQueue } = load(path.join(root, 'lib/mail-queue.ts'));
const { getIdentityPool } = load(path.join(root, 'lib/db.ts'));
let stopped = false;
process.on('SIGINT', () => { stopped = true; });
process.on('SIGTERM', () => { stopped = true; });
const once = process.argv.includes('--once');
(async () => {
  do {
    try { const result = await processMailQueue(once ? 10 : 5); if (once) console.log(JSON.stringify(result)); }
    catch { console.error('Mail worker unavailable. Check PostgreSQL and mail configuration.'); if (once) process.exitCode = 1; }
    if (!once && !stopped) await new Promise(resolve => setTimeout(resolve, 5000));
  } while (!once && !stopped);
  await getIdentityPool().end();
})().catch(() => { console.error('Mail worker stopped.'); process.exitCode = 1; });
