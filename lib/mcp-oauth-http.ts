
import { translate } from "@/lib/translations";
import { logger } from '@/lib/logger';
import { OAuthError, oauthOrigin, personalResource, oauthScopes, registerClient, prepareConsent, completeConsent, exchangeToken, revokeToken, connections, revokeConnection } from '@/lib/mcp-oauth';
import { availableOAuthScopes } from '@/lib/mcp-oauth';
import { mcpLanguage, oauthDescription } from '@/lib/mcp-localization';
import { DEFAULT_LANG } from '@/lib/language';

const headers = { 'cache-control': 'no-store', pragma: 'no-cache', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' };
export function oauthMetadata(kind: 'server' | 'resource', req?: Request) {
  const lang = req ? mcpLanguage(req) : DEFAULT_LANG;
  try {
    const issuer = oauthOrigin();
    return Response.json(kind === 'server' ? {
      issuer, authorization_endpoint: `${issuer}/oauth/authorize`, token_endpoint: `${issuer}/api/oauth/token`,
      registration_endpoint: `${issuer}/api/oauth/register`, revocation_endpoint: `${issuer}/api/oauth/revoke`,
      response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'],
      token_endpoint_auth_methods_supported: ['none'], code_challenge_methods_supported: ['S256'], scopes_supported: availableOAuthScopes(),
    } : { resource: personalResource(), authorization_servers: [issuer], scopes_supported: availableOAuthScopes(), bearer_methods_supported: ['header'], resource_name: translate(lang, "mcp.oauth.http.axly.authorized.mcp") }, { headers });
  } catch (error) { logger.error('oauth.not_configured', { error }); return Response.json({ error: 'server_not_configured', error_description: oauthDescription('server_not_configured', lang) }, { status: 503, headers }); }
}
async function readBody(req: Request): Promise<Record<string, unknown>> {
  const reader = req.body?.getReader(); if (!reader) throw new OAuthError('invalid_request');
  const parts: Uint8Array[] = []; let length = 0;
  while (true) {
    const { done, value } = await reader.read(); if (done) break;
    length += value.length; if (length > 16384) { await reader.cancel(); throw new OAuthError('invalid_request', 413); } parts.push(value);
  }
  const text = Buffer.concat(parts).toString('utf8');
  if (req.headers.get('content-type')?.split(';')[0] === 'application/x-www-form-urlencoded') {
    const p = new URLSearchParams(text); for (const key of p.keys()) if (p.getAll(key).length !== 1) throw new OAuthError('invalid_request');
    return Object.fromEntries(p);
  }
  if (req.headers.get('content-type')?.split(';')[0] !== 'application/json') throw new OAuthError('invalid_request', 415);
  try { const b = JSON.parse(text); if (!b || typeof b !== 'object' || Array.isArray(b)) throw Error(); return b; } catch { throw new OAuthError('invalid_request'); }
}
export async function oauthRoute(req: Request, action: string) {
  try {
    const origin = oauthOrigin();
    if (req.headers.has('origin') && req.headers.get('origin') !== origin) throw new OAuthError('origin_refused', 403);
    if (['consent', 'connections'].includes(action) && req.method !== 'GET' && req.headers.get('origin') !== origin) throw new OAuthError('origin_refused', 403);
    if (action === 'consent' && req.method === 'GET') return Response.json(await prepareConsent(req), { headers });
    if (action === 'connections' && req.method === 'GET') return Response.json(await connections(req), { headers });
    const b = await readBody(req);
    if (action === 'register') return Response.json(await registerClient(b), { status: 201, headers });
    if (action === 'consent') return Response.json(await completeConsent(req, b), { headers });
    if (action === 'token') return Response.json(await exchangeToken(b), { headers });
    if (action === 'revoke') { await revokeToken(b); return new Response(null, { status: 200, headers }); }
    if (action === 'connections') { if (typeof b.id !== 'string' || b.id.length > 100) throw new OAuthError('invalid_request'); await revokeConnection(req, b.id); return Response.json({ ok: true }, { headers }); }
    throw new OAuthError('invalid_request');
  } catch (e) {
    if (!(e instanceof OAuthError)) logger.error('oauth.failure', { error: e });
    const status = e instanceof OAuthError ? e.status : 503;
    const code = e instanceof OAuthError ? e.code : 'temporarily_unavailable';
    return Response.json({ error: code, error_description: oauthDescription(code, mcpLanguage(req)) }, { status, headers: { ...headers, ...(status === 429 ? { 'retry-after': '60' } : {}) } });
  }
}
