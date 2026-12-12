import { logger } from '@/lib/logger';

/** Node.js-only startup marker, loaded from instrumentation.ts register(). */
export function logStartup(): void {
  logger.info('app.start', { pid: process.pid, node: process.version, env: process.env.NODE_ENV, logLevel: process.env.AXLY_LOG_LEVEL || 'info' });
}
