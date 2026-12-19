const path = require('node:path');
const fs = require('node:fs');
const DEPLOY_PAUSE_PROTOCOL = 1;
const { load, root } = require('./lib/load-typescript.cjs');
require('@next/env').loadEnvConfig(root, process.env.NODE_ENV === 'development', { info() {}, error() {} });
const { processMailQueue } = load(path.join(root, 'lib/mail-queue.ts'));
const { getIdentityPool } = load(path.join(root, 'lib/db.ts'));
const { ensureMailSchema } = load(path.join(root, 'lib/mail-schema.ts'));
// The existing deployment-managed worker also retries durable Paddle deliveries.
const paddleEnabled = Boolean(process.env.PADDLE_WEBHOOK_SECRET && process.env.PADDLE_ENVIRONMENT);
const processPaddleInbox = paddleEnabled ? load(path.join(root, 'lib/paddle-billing.ts')).processPaddleInbox : null;
const creemEnabled = Boolean(process.env.CREEM_API_KEY && process.env.CREEM_WEBHOOK_SECRET && process.env.CREEM_ENVIRONMENT);
const processCreemInbox = creemEnabled ? load(path.join(root, 'lib/creem-billing.ts')).processCreemInbox : null;
// Structured logs (journald). Falls back to silence if the logger cannot be loaded.
const silent = { info() {}, warn() {}, error() {} };
const logger = load(path.join(root, 'lib/logger.ts')).logger || silent;
const FAILURE_LOG_INTERVAL_MS = 5 * 60 * 1000;
let failingSince = 0, lastFailureLog = 0, failures = 0;
function reportFailure(event, error) {
  const at = Date.now(); failures++;
  if (!failingSince) failingSince = at;
  // First failure, then at most one entry every 5 minutes while the outage lasts.
  if (at - lastFailureLog < FAILURE_LOG_INTERVAL_MS) return;
  lastFailureLog = at;
  logger.error(event, { error, consecutiveFailures: failures, failingForSeconds: Math.round((at - failingSince) / 1000) });
}
function reportRecovery() {
  if (!failingSince) return;
  logger.info('mail.worker_recovered', { afterFailures: failures, downtimeSeconds: Math.round((Date.now() - failingSince) / 1000) });
  failingSince = 0; lastFailureLog = 0; failures = 0;
}
let stopped = false;
process.on('SIGINT', () => { stopped = true; });
process.on('SIGTERM', () => { stopped = true; });
const once = process.argv.includes('--once');
(async () => {
  if (!once) logger.info('mail.worker_started', { pid: process.pid });
  let paused = false;
  do {
    // Also protects against an external service restart while deployment is
    // holding a database snapshot. Do not claim, expire or deliver any mail.
    if (DEPLOY_PAUSE_PROTOCOL && fs.existsSync(path.join(root, '.data', 'deploy-maintenance'))) {
      if (!paused && !once) logger.info('mail.worker_paused', { reason: 'deployment maintenance' });
      paused = true;
      try {
        await ensureMailSchema();
        await getIdentityPool().query("INSERT INTO internal_mail_worker_state (id,heartbeat_at) VALUES ('worker',$1) ON CONFLICT(id) DO UPDATE SET heartbeat_at=excluded.heartbeat_at", [new Date().toISOString()]);
        reportRecovery();
      } catch (error) { reportFailure('mail.worker_heartbeat_failed', error); if (once) { console.error('Paused mail worker heartbeat unavailable.'); process.exitCode = 1; } }
      if (once) { console.log(JSON.stringify({ processed: 0, maintenance: true })); break; }
      await new Promise(resolve => setTimeout(resolve, 1000));
      continue;
    }
    if (paused && !once) logger.info('mail.worker_resumed');
    paused = false;
    if (processPaddleInbox) {
      try { await processPaddleInbox(5); }
      catch (error) { logger.error('billing.paddle_worker_failed', { error }); if (once) process.exitCode = 1; }
    }
    if (processCreemInbox) {
      try { await processCreemInbox(5); }
      catch { logger.error('billing.creem_worker_failed'); if (once) process.exitCode = 1; }
    }
    try {
      const result = await processMailQueue(once ? 10 : 5);
      reportRecovery();
      if (once) console.log(JSON.stringify(result));
      else if (result.processed) logger.info('mail.batch', result);
    }
    catch (error) { reportFailure('mail.worker_failed', error); if (once) { console.error('Mail worker unavailable. Check PostgreSQL and mail configuration.'); process.exitCode = 1; } }
    if (!once && !stopped) await new Promise(resolve => setTimeout(resolve, 5000));
  } while (!once && !stopped);
  if (!once) logger.info('mail.worker_stopped');
  await getIdentityPool().end();
})().catch(error => { logger.error('mail.worker_crashed', { error }); console.error('Mail worker stopped.'); process.exitCode = 1; });
