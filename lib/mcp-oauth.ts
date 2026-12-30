import { translate } from '@/lib/translations';
import { randomBytes, createHash } from 'node:crypto';
import { getIdentityPool } from '@/lib/db';
import { ensureInternalAuth, tokenHash } from '@/lib/auth/internal';
import { getSessionFromRequest, type SessionPayload } from '@/lib/auth/session';
import { identityTransaction, type IdentityQuery, type IdentityResult } from '@/lib/identity-transaction';
import { communityOnlyEnabled } from '@/lib/app-features';
import { listWorkspaces } from '@/lib/workspaces';

export const oauthScopes = {
  'categories:propose': translate('fr', 'McpCategories.scope'),
  'prompts:read': translate('fr', 'ui.oauth.promptsReadScope'),
  'favorites:read': translate('fr', 'ui.oauth.favorites'),
  'collections:read': translate('fr', 'ui.oauth.collectionsReadScope'),
  'private:read': translate('fr', 'ui.oauth.privateReadScope'),
  'prompts:write': translate('fr', 'McpDrafts.communityScope'),
  'prompts:publish': translate('fr', "components.axly.OAuthConsent.publish.my.community.prompts.after.confirmation.in.axly"),
  'teams:read': translate('fr', 'ui.oauth.teamsReadScope'),
  'teams:write': translate('fr', 'McpDrafts.teamsScope'),
  'teams:publish': translate('fr', "components.axly.OAuthConsent.publish.my.teams.prompts.after.confirmation.in.axly"),
} as const;
export const availableOAuthScopes = () => Object.keys(oauthScopes).filter(s => !communityOnlyEnabled() || !s.startsWith('teams:'));
export class OAuthError extends Error {
  constructor(public code: string, public status = 400) { super(code); }
}
const secret = () => randomBytes(32).toString('base64url');
const iso = (ms = 0) => new Date(Date.now() + ms).toISOString();
export function oauthOrigin(): string {
  let url: URL;
  try { url = new URL(process.env.NEXT_PUBLIC_APP_URL ?? ''); } catch { throw new OAuthError('server_not_configured', 503); }
  if (url.username || url.password || (url.protocol !== 'https:' && !(process.env.NODE_ENV !== 'production' && url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) throw new OAuthError('https_required', 503);
  return url.origin;
}
export const personalResource = () => `${oauthOrigin()}/api/mcp/personal`;
export function parseScopes(value: unknown): string[] {
  if (typeof value !== 'string' || value.length > 200) throw new OAuthError('invalid_scope');
  const scopes = [...new Set(value.split(' ').filter(Boolean))];
  if (!scopes.length || scopes.some(s => !Object.hasOwn(oauthScopes, s)) || scopes.length === 1 && scopes[0] === 'private:read') throw new OAuthError('invalid_scope');
  if (scopes.some(s => !availableOAuthScopes().includes(s)) || scopes.some(s => ['teams:write','teams:publish'].includes(s)) && !scopes.includes('teams:read')) throw new OAuthError('invalid_scope');
  return scopes;
}
export const oauthDDL = `
CREATE TABLE IF NOT EXISTS internal_oauth_clients (id text PRIMARY KEY,name text NOT NULL,redirect_uris text NOT NULL,created_at text NOT NULL);
CREATE TABLE IF NOT EXISTS internal_oauth_requests (id_hash text PRIMARY KEY,user_id text NOT NULL,session_hash text NOT NULL,parameters text NOT NULL,expires_at text NOT NULL);
CREATE TABLE IF NOT EXISTS internal_oauth_codes (code_hash text PRIMARY KEY,user_id text NOT NULL,client_id text NOT NULL,redirect_uri text NOT NULL,challenge text NOT NULL,scope text NOT NULL,resource text NOT NULL,credential_hash text NOT NULL,expires_at text NOT NULL,used_grant_id text);
CREATE TABLE IF NOT EXISTS internal_oauth_grants (id text PRIMARY KEY,user_id text NOT NULL,client_id text NOT NULL,scope text NOT NULL,resource text NOT NULL,credential_hash text NOT NULL,created_at text NOT NULL,expires_at text NOT NULL,revoked_at text);
CREATE TABLE IF NOT EXISTS internal_oauth_tokens (token_hash text PRIMARY KEY,grant_id text NOT NULL REFERENCES internal_oauth_grants(id) ON DELETE CASCADE,kind text NOT NULL CHECK(kind IN ('access','refresh')),expires_at text NOT NULL,used_at text);
CREATE INDEX IF NOT EXISTS internal_oauth_grants_user_idx ON internal_oauth_grants(user_id);
CREATE INDEX IF NOT EXISTS internal_oauth_tokens_grant_idx ON internal_oauth_tokens(grant_id);
CREATE TABLE IF NOT EXISTS internal_oauth_code_workspaces (code_hash text NOT NULL REFERENCES internal_oauth_codes(code_hash) ON DELETE CASCADE,organization_id text NOT NULL,PRIMARY KEY(code_hash,organization_id));
CREATE TABLE IF NOT EXISTS internal_oauth_grant_workspaces (grant_id text NOT NULL REFERENCES internal_oauth_grants(id) ON DELETE CASCADE,organization_id text NOT NULL,PRIMARY KEY(grant_id,organization_id));
`;
let ready: Promise<void> | undefined;
export function ensureOAuth(): Promise<void> {
  ready ??= ensureInternalAuth().then(() => getIdentityPool().query(oauthDDL)).then(() => undefined).catch(e => { ready = undefined; throw e; });
  return ready;
}
export async function oauthLimit(key: string, max: number, duration: number) {
  await ensureOAuth();
  const result = await getIdentityPool().query(`INSERT INTO internal_auth_limits (key_hash,attempts,window_end) VALUES ($1,1,$2)
    ON CONFLICT(key_hash) DO UPDATE SET attempts=CASE WHEN internal_auth_limits.window_end < $3 THEN 1 ELSE internal_auth_limits.attempts+1 END,
    window_end=CASE WHEN internal_auth_limits.window_end < $3 THEN $2 ELSE internal_auth_limits.window_end END RETURNING attempts`, [tokenHash('oauth:' + key), iso(duration), iso()]);
  if (Number(result.rows[0].attempts) > max) throw new OAuthError('slow_down', 429);
}
function redirectValid(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const u = new URL(value);
    return !u.hash && !u.username && !u.password && (u.protocol === 'https:' || u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname));
  } catch { return false; }
}
export async function registerClient(b: Record<string, unknown>) {
  oauthOrigin(); await oauthLimit('registration', 30, 3600000);
  if (typeof b.client_name !== 'string' || !b.client_name.trim() || b.client_name.length > 100 || /[\x00-\x1f\x7f]/.test(b.client_name) ||
    !Array.isArray(b.redirect_uris) || !b.redirect_uris.length || b.redirect_uris.length > 5 || !b.redirect_uris.every(redirectValid) ||
    (b.token_endpoint_auth_method !== undefined && b.token_endpoint_auth_method !== 'none') ||
    (b.grant_types !== undefined && (!Array.isArray(b.grant_types) || !b.grant_types.length || b.grant_types.some(t => !['authorization_code', 'refresh_token'].includes(t)))) ||
    (b.response_types !== undefined && (!Array.isArray(b.response_types) || b.response_types.length !== 1 || b.response_types[0] !== 'code'))) throw new OAuthError('invalid_client_metadata');
  const id = secret();
  const count = await getIdentityPool().query('SELECT count(*) AS n FROM internal_oauth_clients');
  if (Number(count.rows[0].n) >= 10000) throw new OAuthError('registration_unavailable', 503);
  await getIdentityPool().query('INSERT INTO internal_oauth_clients (id,name,redirect_uris,created_at) VALUES ($1,$2,$3,$4)', [id, b.client_name.trim(), JSON.stringify(b.redirect_uris), iso()]);
  return { client_id: id, client_name: b.client_name.trim(), redirect_uris: b.redirect_uris, token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] };
}
const sessionHash = (req: Request) => tokenHash((req.headers.get('cookie') ?? '').match(/(?:^|;\s*)app_session=([^;]+)/)?.[1] ?? '');
export async function oauthUser(req: Request): Promise<SessionPayload> {
  const user = await getSessionFromRequest(req); if (!user) throw new OAuthError('login_required', 401); return user;
}
export async function prepareConsent(req: Request) {
  oauthOrigin(); const user = await oauthUser(req); await oauthLimit('consent:' + user.sub, 60, 60000);
  const p = new URL(req.url).searchParams;
  for (const key of p.keys()) if (p.getAll(key).length > 1) throw new OAuthError('invalid_request');
  const scopes = parseScopes(p.get('scope'));
  if (p.get('response_type') !== 'code' || p.get('code_challenge_method') !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(p.get('code_challenge') ?? '') || p.get('resource') !== personalResource() || (p.get('state')?.length ?? 0) > 1024) throw new OAuthError('invalid_request');
  const found = await getIdentityPool().query('SELECT * FROM internal_oauth_clients WHERE id=$1', [p.get('client_id') ?? '']);
  const client = found.rows[0];
  if (!client || !JSON.parse(client.redirect_uris).includes(p.get('redirect_uri'))) throw new OAuthError('invalid_redirect_uri');
  const requestId = secret();
  await getIdentityPool().query('DELETE FROM internal_oauth_requests WHERE expires_at < $1', [iso()]);
  await getIdentityPool().query('INSERT INTO internal_oauth_requests (id_hash,user_id,session_hash,parameters,expires_at) VALUES ($1,$2,$3,$4,$5)',
    [tokenHash(requestId), user.sub, sessionHash(req), JSON.stringify(Object.fromEntries(p)), iso(600000)]);
  const workspaces = scopes.includes('teams:read') ? (await listWorkspaces(user.sub)).filter(w => w.status === 'active').map(w => ({ id: w.id, name: w.name, slug: w.slug, role: w.role })) : [];
  return { requestId, clientName: client.name, redirectUri: p.get('redirect_uri'), scopes, userName: user.name, workspaces };
}
export async function completeConsent(req: Request, b: Record<string, unknown>) {
  const user = await oauthUser(req); await ensureOAuth();
  if (typeof b.requestId !== 'string' || !['allow', 'deny'].includes(String(b.decision))) throw new OAuthError('invalid_request');
  const code = secret(); const hash = sessionHash(req);
  const selectedWorkspaces = Array.isArray(b.workspaceIds) ? b.workspaceIds : [];
  if (selectedWorkspaces.length > 100 || selectedWorkspaces.some(id => typeof id !== 'string')) throw new OAuthError('invalid_request');
  return identityTransaction((function* (): Generator<IdentityQuery, { redirect: string }, IdentityResult> {
    const pending = yield { sql: 'DELETE FROM internal_oauth_requests WHERE id_hash=$1 AND user_id=$2 AND session_hash=$3 AND expires_at>$4 RETURNING parameters', params: [tokenHash(String(b.requestId)), user.sub, hash, iso()] };
    if (!pending.rows[0]) throw new OAuthError('invalid_request');
    const p = JSON.parse(String(pending.rows[0].parameters));
    const target = new URL(p.redirect_uri); if (p.state) target.searchParams.set('state', p.state);
    if (b.decision === 'deny') { target.searchParams.set('error', 'access_denied'); return { redirect: target.toString() }; }
    const scopes = parseScopes(b.scope);
    if (scopes.some(s => !parseScopes(p.scope).includes(s))) throw new OAuthError('invalid_scope');
    if (scopes.includes('teams:read') && !selectedWorkspaces.length) throw new OAuthError('invalid_scope');
    if (!scopes.includes('teams:read') && selectedWorkspaces.length) throw new OAuthError('invalid_scope');
    for (const id of new Set(selectedWorkspaces)) {
      const member = yield { sql: "SELECT m.organization_id FROM organization_memberships m JOIN organizations o ON o.id=m.organization_id WHERE m.user_id=$1 AND m.organization_id=$2 AND m.status='active' AND o.status='active'", params: [user.sub, id] };
      if (!member.rows.length) throw new OAuthError('invalid_scope');
    }
    const account = yield { sql: 'SELECT password_hash FROM internal_users WHERE id=$1', params: [user.sub] };
    yield { sql: 'INSERT INTO internal_oauth_codes (code_hash,user_id,client_id,redirect_uri,challenge,scope,resource,credential_hash,expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      params: [tokenHash(code), user.sub, p.client_id, p.redirect_uri, p.code_challenge, scopes.join(' '), p.resource, tokenHash(String(account.rows[0].password_hash)), iso(120000)] };
    for (const id of new Set(selectedWorkspaces)) yield { sql: 'INSERT INTO internal_oauth_code_workspaces (code_hash,organization_id) VALUES ($1,$2)', params: [tokenHash(code), id] };
    target.searchParams.set('code', code); return { redirect: target.toString() };
  })());
}

export interface OAuthIdentity { grantId: string; userId: string; email: string; name: string; scopes: string[]; workspaceIds: string[] }
function* grantActive(id: string): Generator<IdentityQuery, Record<string, unknown> | null, IdentityResult> {
  const r = yield { sql: `SELECT g.*,u.email,u.password_hash FROM internal_oauth_grants g JOIN internal_users u ON u.id=g.user_id LEFT JOIN internal_user_state s ON s.user_id=u.id
    WHERE g.id=$1 AND g.revoked_at IS NULL AND g.expires_at>$2 AND COALESCE(s.status,'active')='active'`, params: [id, iso()] };
  const g = r.rows[0]; return g && g.credential_hash === tokenHash(String(g.password_hash)) ? g : null;
}
export async function exchangeToken(b: Record<string, unknown>) {
  await oauthLimit('token', 600, 60000);
  if (b.resource !== personalResource() || typeof b.client_id !== 'string') throw new OAuthError('invalid_target');
  const access = secret(), refresh = secret(), grantId = secret();
  // Invalid reuse must commit the revocation before returning an error.
  const result = await identityTransaction((function* (): Generator<IdentityQuery, Record<string, unknown> | null, IdentityResult> {
    let id = grantId; let scopes: string;
    if (b.grant_type === 'authorization_code') {
      if (typeof b.code !== 'string' || !/^[A-Za-z0-9._~-]{43,128}$/.test(String(b.code_verifier ?? ''))) return null;
      const c = yield { sql: 'SELECT * FROM internal_oauth_codes WHERE code_hash=$1', params: [tokenHash(b.code)] };
      const row = c.rows[0];
      const challenge = createHash('sha256').update(String(b.code_verifier)).digest('base64url');
      if (!row || row.client_id !== b.client_id || row.redirect_uri !== b.redirect_uri || row.resource !== b.resource || row.challenge !== challenge) return null;
      if (row.used_grant_id) { yield { sql: 'UPDATE internal_oauth_grants SET revoked_at=$1 WHERE id=$2', params: [iso(), row.used_grant_id] }; return null; }
      if (String(row.expires_at) <= iso()) return null;
      const u = yield { sql: "SELECT u.password_hash FROM internal_users u LEFT JOIN internal_user_state s ON s.user_id=u.id WHERE u.id=$1 AND COALESCE(s.status,'active')='active'", params: [row.user_id] };
      if (!u.rows[0] || row.credential_hash !== tokenHash(String(u.rows[0].password_hash))) return null;
      scopes = String(row.scope);
      yield { sql: 'INSERT INTO internal_oauth_grants (id,user_id,client_id,scope,resource,credential_hash,created_at,expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', params: [id, row.user_id, b.client_id, scopes, b.resource, row.credential_hash, iso(), iso(30 * 86400000)] };
      yield { sql: 'UPDATE internal_oauth_codes SET used_grant_id=$1 WHERE code_hash=$2', params: [id, tokenHash(b.code)] };
      yield { sql: 'INSERT INTO internal_oauth_grant_workspaces (grant_id,organization_id) SELECT $1,organization_id FROM internal_oauth_code_workspaces WHERE code_hash=$2', params: [id, tokenHash(b.code)] };
    } else if (b.grant_type === 'refresh_token') {
      if (typeof b.refresh_token !== 'string') return null;
      const t = yield { sql: "SELECT * FROM internal_oauth_tokens WHERE token_hash=$1 AND kind='refresh'", params: [tokenHash(b.refresh_token)] };
      const row = t.rows[0]; if (!row) return null;
      const g = yield* grantActive(String(row.grant_id));
      if (!g || g.client_id !== b.client_id || g.resource !== b.resource) return null;
      if (row.used_at) { yield { sql: 'UPDATE internal_oauth_grants SET revoked_at=$1 WHERE id=$2', params: [iso(), row.grant_id] }; return null; }
      if (String(row.expires_at) <= iso() || b.scope !== undefined && b.scope !== g.scope) return null;
      id = String(row.grant_id); scopes = String(g.scope);
      yield { sql: 'UPDATE internal_oauth_tokens SET used_at=$1 WHERE token_hash=$2', params: [iso(), tokenHash(b.refresh_token)] };
    } else throw new OAuthError('unsupported_grant_type');
    yield { sql: "INSERT INTO internal_oauth_tokens (token_hash,grant_id,kind,expires_at) VALUES ($1,$2,'access',$3)", params: [tokenHash(access), id, iso(3600000)] };
    yield { sql: "INSERT INTO internal_oauth_tokens (token_hash,grant_id,kind,expires_at) VALUES ($1,$2,'refresh',$3)", params: [tokenHash(refresh), id, iso(30 * 86400000)] };
    return { access_token: access, refresh_token: refresh, token_type: 'Bearer', expires_in: 3600, scope: scopes };
  })());
  if (!result) throw new OAuthError('invalid_grant'); return result;
}
export async function bearerIdentity(req: Request): Promise<OAuthIdentity | null> {
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(req.headers.get('authorization') ?? '');
  if (!match) return null;
  await ensureOAuth();
  const t = await getIdentityPool().query(`SELECT g.id,g.user_id,g.scope,g.resource,g.credential_hash,u.email,u.name,u.password_hash FROM internal_oauth_tokens t
    JOIN internal_oauth_grants g ON g.id=t.grant_id JOIN internal_users u ON u.id=g.user_id LEFT JOIN internal_user_state s ON s.user_id=u.id
    WHERE t.token_hash=$1 AND t.kind='access' AND t.expires_at>$2 AND g.expires_at>$2 AND g.revoked_at IS NULL AND COALESCE(s.status,'active')='active'`, [tokenHash(match[1]), iso()]);
  const g = t.rows[0];
  if (!g || g.resource !== personalResource() || g.credential_hash !== tokenHash(g.password_hash)) return null;
  const workspaces = await getIdentityPool().query('SELECT organization_id FROM internal_oauth_grant_workspaces WHERE grant_id=$1', [g.id]);
  return { grantId: g.id, userId: g.user_id, email: g.email, name: g.name, scopes: String(g.scope).split(' '), workspaceIds: workspaces.rows.map(r => String(r.organization_id)) };
}
export async function authorizedGrant(grantId: string, userId: string): Promise<OAuthIdentity | null> {
  await ensureOAuth();
  const result = await getIdentityPool().query(`SELECT g.*,u.email,u.name,u.password_hash FROM internal_oauth_grants g JOIN internal_users u ON u.id=g.user_id LEFT JOIN internal_user_state s ON s.user_id=u.id
    WHERE g.id=$1 AND g.user_id=$2 AND g.expires_at>$3 AND g.revoked_at IS NULL AND COALESCE(s.status,'active')='active'`, [grantId, userId, iso()]);
  const g = result.rows[0]; if (!g || g.resource !== personalResource() || g.credential_hash !== tokenHash(g.password_hash)) return null;
  const workspaces = await getIdentityPool().query('SELECT organization_id FROM internal_oauth_grant_workspaces WHERE grant_id=$1', [g.id]);
  return { grantId: g.id, userId: g.user_id, email: g.email, name: g.name, scopes: String(g.scope).split(' '), workspaceIds: workspaces.rows.map(r => String(r.organization_id)) };
}
export async function connections(req: Request) {
  const user = await oauthUser(req); await ensureOAuth();
  const r = await getIdentityPool().query(`SELECT g.id,c.name AS client_name,g.scope,g.created_at,g.expires_at,g.revoked_at,g.credential_hash,u.password_hash FROM internal_oauth_grants g JOIN internal_oauth_clients c ON c.id=g.client_id JOIN internal_users u ON u.id=g.user_id WHERE g.user_id=$1 ORDER BY g.created_at DESC LIMIT 100`, [user.sub]);
  const workspaces = await getIdentityPool().query('SELECT w.grant_id,o.id,o.name,o.slug FROM internal_oauth_grant_workspaces w JOIN internal_oauth_grants g ON g.id=w.grant_id JOIN organizations o ON o.id=w.organization_id WHERE g.user_id=$1', [user.sub]).catch(async e => {
    // Old Community installations do not have Teams tables until first use.
    if ((e as { code?: string }).code === '42P01' || (e as Error).message?.includes('no such table')) return { rows: [] };
    throw e;
  });
  return { connections: r.rows.map(r => ({ id: r.id, client_name: r.client_name, scope: r.scope,
    created_at: r.created_at, expires_at: r.expires_at, revoked_at: r.revoked_at, invalidated: r.credential_hash !== tokenHash(r.password_hash),
    workspaces: workspaces.rows.filter(w => w.grant_id === r.id).map(w => ({ id: w.id, name: w.name, slug: w.slug })) })) };
}
export async function revokeConnection(req: Request, id: string) {
  const user = await oauthUser(req); await ensureOAuth();
  await getIdentityPool().query('UPDATE internal_oauth_grants SET revoked_at=$1 WHERE id=$2 AND user_id=$3 AND revoked_at IS NULL', [iso(), id, user.sub]);
}
export async function revokeToken(b: Record<string, unknown>) {
  await oauthLimit('revoke', 120, 60000);
  if (typeof b.token !== 'string' || typeof b.client_id !== 'string') throw new OAuthError('invalid_request');
  await getIdentityPool().query(`UPDATE internal_oauth_grants SET revoked_at=$1 WHERE client_id=$2 AND id IN (SELECT grant_id FROM internal_oauth_tokens WHERE token_hash=$3)`, [iso(), b.client_id, tokenHash(b.token)]);
}
