/**
 * Structured application logs: one JSON object per line on stdout/stderr,
 * collected by journald in production (`journalctl -u axly`).
 *
 * - levels: debug < info < warn < error (AXLY_LOG_LEVEL, default "info")
 * - every entry: ts, level, service, event (+ requestId, method, path when known)
 * - secrets never reach the output: sensitive keys, known secret values from the
 *   environment, credentials in URLs and token-bearing URL parts are redacted.
 *
 * No Node-only imports: usable from proxy.ts, route handlers and instrumentation.
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
export type LogFields = Record<string, unknown>;

export const REQUEST_ID_HEADER = 'x-request-id';
const LEVELS: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const SYSLOG_PREFIX: Record<LogLevel, string> = { debug: '<7>', info: '<6>', warn: '<4>', error: '<3>' };
const REDACTED = '[REDACTED]';
const SENSITIVE_KEY = /pass(word)?|secret|token|api[-_]?key|private[-_]?key|authorization|cookie|session|credential|database[-_]?url|signature|^code$|code[-_]?verifier/i;
const SENSITIVE_ENV = /SECRET|PASSWORD|TOKEN|KEY|CREDENTIAL|DATABASE_URL|CONNECTION_STRING/i;
const SENSITIVE_QUERY = /^(token|code|state|ref|code_verifier|client_secret|access_token|refresh_token|id_token|password|key)$/i;
const TOKEN_PATH = /^(\/(?:api\/)?invit(?:e|ations)\/)[^/?#]+/i;
const MAX_STRING = 4000;
const MAX_DEPTH = 5;

let secretValues: string[] | null = null;
function knownSecrets(): string[] {
  if (secretValues) return secretValues;
  const values = new Set<string>();
  const env: Record<string, string | undefined> = typeof process !== 'undefined' ? process.env : {};
  for (const [key, value] of Object.entries(env)) {
    if (!value || value.length < 6 || !SENSITIVE_ENV.test(key)) continue;
    values.add(value);
    try { const password = decodeURIComponent(new URL(value).password); if (password.length >= 4) values.add(password); } catch { /* not a URL */ }
  }
  secretValues = [...values].sort((a, b) => b.length - a.length);
  return secretValues;
}

function scrubString(value: string): string {
  let text = value;
  for (const secret of knownSecrets()) if (text.includes(secret)) text = text.split(secret).join(REDACTED);
  text = text
    .replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi, `$1${REDACTED}@`)
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/g, `$1 ${REDACTED}`);
  return text.length > MAX_STRING ? text.slice(0, MAX_STRING) + '…[truncated]' : text;
}

/** Path for logs: no query string, token-bearing segments masked. */
export function sanitizePath(input: string): string {
  let path = input;
  try { path = new URL(input, 'http://local').pathname; } catch { path = input.split(/[?#]/)[0] ?? ''; }
  return scrubString(path.replace(TOKEN_PATH, `$1${REDACTED}`));
}

/** Full URL for logs: credentials and sensitive query values masked. */
export function sanitizeUrl(input: string): string {
  try {
    const url = new URL(input, 'http://local');
    for (const key of [...url.searchParams.keys()]) if (SENSITIVE_QUERY.test(key)) url.searchParams.set(key, REDACTED);
    const path = sanitizePath(url.pathname) + (url.search ? url.search.replace(/%5BREDACTED%5D/g, REDACTED) : '');
    return input.startsWith('/') ? path : scrubString(`${url.origin}${path}`);
  } catch { return sanitizePath(input); }
}

function sanitize(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return scrubString(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (value instanceof Error) return errorFields(value);
  if (typeof value !== 'object') return String(value);
  if (seen.has(value)) return '[Circular]';
  if (depth >= MAX_DEPTH) return '[Truncated]';
  seen.add(value);
  if (Array.isArray(value)) return value.slice(0, 50).map(item => sanitize(item, depth + 1, seen));
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    out[key] = SENSITIVE_KEY.test(key) && item !== null && item !== undefined && typeof item !== 'boolean' ? REDACTED : sanitize(item, depth + 1, seen);
  }
  return out;
}

/** Error details safe for logs (stack kept, secrets removed). */
export function errorFields(error: unknown): LogFields {
  if (!(error instanceof Error)) return { name: 'NonError', message: scrubString(String(error)) };
  const fields: LogFields = { name: error.name, message: scrubString(error.message) };
  const extra = error as Error & { code?: unknown; status?: unknown; digest?: unknown; cause?: unknown };
  if (typeof extra.code === 'string' || typeof extra.code === 'number') fields.code = extra.code;
  if (typeof extra.status === 'number') fields.status = extra.status;
  if (typeof extra.digest === 'string') fields.digest = extra.digest;
  if (error.stack) fields.stack = scrubString(error.stack);
  if (extra.cause !== undefined) fields.cause = extra.cause instanceof Error ? { name: extra.cause.name, message: scrubString(extra.cause.message) } : scrubString(String(extra.cause));
  return fields;
}

/** Context of an incoming request: id set by proxy.ts, method, sanitized path. */
export function requestFields(req: Request | { headers: Headers | Record<string, string | string[] | undefined>; method?: string; url?: string; path?: string }): LogFields {
  const headers = req.headers;
  const header = (name: string) => { const raw = headers instanceof Headers ? headers.get(name) : headers[name]; return (Array.isArray(raw) ? raw[0] : raw) || undefined; };
  const target = 'path' in req && req.path ? req.path : req.url;
  return { requestId: header(REQUEST_ID_HEADER), method: req.method, path: target ? sanitizePath(target) : undefined, ip: clientIp(header('x-forwarded-for')) };
}

/** Client address set by Caddy (it replaces any X-Forwarded-For sent by the client). */
function clientIp(forwarded: string | undefined): string | undefined {
  const first = forwarded?.split(',')[0]?.trim();
  return first && /^[0-9a-f.:]{3,45}$/i.test(first) ? first : undefined;
}

export function newRequestId(): string { return crypto.randomUUID(); }

function threshold(): number {
  const configured = (typeof process !== 'undefined' ? process.env.AXLY_LOG_LEVEL : undefined)?.toLowerCase() as LogLevel | undefined;
  return LEVELS[configured && configured in LEVELS ? configured : 'info'];
}

export function log(level: LogLevel, event: string, fields: LogFields = {}): void {
  if (LEVELS[level] < threshold()) return;
  try {
    const entry = { ts: new Date().toISOString(), level, service: 'axly', event, ...(sanitize(fields) as LogFields) };
    const json = JSON.stringify(entry, (_key, value) => value === undefined ? undefined : value);
    // Under systemd, a syslog prefix sets the journald priority (journalctl -p warning)
    // and is stripped from the stored message.
    const line = (typeof process !== 'undefined' && process.env.JOURNAL_STREAM ? SYSLOG_PREFIX[level] : '') + json;
    if (level === 'error' || level === 'warn') console.error(line); else console.log(line);
  } catch {
    console.error(JSON.stringify({ ts: new Date().toISOString(), level: 'error', service: 'axly', event: 'logger.failure', original: event }));
  }
}

export const logger = {
  debug: (event: string, fields?: LogFields) => log('debug', event, fields),
  info: (event: string, fields?: LogFields) => log('info', event, fields),
  warn: (event: string, fields?: LogFields) => log('warn', event, fields),
  error: (event: string, fields?: LogFields) => log('error', event, fields),
};
