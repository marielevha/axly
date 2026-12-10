/**
 * Public origin of a request as the browser sees it.
 *
 * Behind a reverse proxy (Caddy, Nginx), Next.js builds `req.url` from its own
 * listening address (e.g. http://localhost:3100), so it must not be used for
 * same-origin checks or absolute redirects. The proxy forwards the original
 * host and scheme in `Host` / `X-Forwarded-Host` / `X-Forwarded-Proto`.
 */
const HOST_PATTERN = /^[A-Za-z0-9.-]+(?::\d{1,5})?$|^\[[0-9A-Fa-f:.]+\](?::\d{1,5})?$/;

function firstValue(value: string | null): string | null {
  const first = value?.split(',')[0]?.trim();
  return first ? first : null;
}

export function requestOrigin(req: Request): string {
  const fallback = new URL(req.url);
  const host = firstValue(req.headers.get('x-forwarded-host')) ?? firstValue(req.headers.get('host'));
  const proto = (firstValue(req.headers.get('x-forwarded-proto')) ?? fallback.protocol.slice(0, -1)).toLowerCase();
  if (!host || !HOST_PATTERN.test(host) || (proto !== 'http' && proto !== 'https')) return fallback.origin;
  return new URL(`${proto}://${host}`).origin;
}

/** Absolute URL on the request's public origin, for redirects. */
export function publicUrl(path: string, req: Request): URL {
  return new URL(path, requestOrigin(req));
}

export function isSameOrigin(req: Request): boolean {
  return req.headers.get('origin') === requestOrigin(req);
}
