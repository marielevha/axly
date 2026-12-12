import type { Instrumentation } from 'next';
import { errorFields, logger, requestFields } from '@/lib/logger';

/** Startup marker in the logs (one per server process). */
export function register(): void {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  logger.info('app.start', { pid: process.pid, node: process.version, env: process.env.NODE_ENV, logLevel: process.env.AXLY_LOG_LEVEL || 'info' });
}

/**
 * Every unhandled server error (route handlers, pages, server actions, proxy),
 * with the request id set by proxy.ts. Next.js still answers with its own error
 * response; this only records a structured, secret-free entry.
 */
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  logger.error('request.unhandled_error', {
    ...requestFields(request),
    routePath: context.routePath,
    routeType: context.routeType,
    renderSource: context.renderSource,
    error: errorFields(error),
  });
};
