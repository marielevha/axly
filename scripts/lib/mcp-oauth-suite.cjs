const assert = require('node:assert/strict');
const { randomBytes, randomUUID, createHash } = require('node:crypto');
module.exports = async ({ base, pool, restart }) => {
  let checks = 0;
  const check = (actual, expected, label) => { assert.deepEqual(actual, expected, label); checks++; };
  const hash = x => createHash('sha256').update(x).digest('hex');
  const scopes = 'prompts:read favorites:read collections:read private:read';
  const resource = base + '/api/mcp/personal';
  const request = async (path, { method = 'GET', cookie, body, token, headers = {}, form = false } = {}) => {
    const r = await fetch(base + path, { method, redirect: 'manual', signal: AbortSignal.timeout(25000), headers: {
      ...(cookie ? { cookie } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}),
      ...(body ? { 'content-type': form ? 'application/x-www-form-urlencoded' : 'application/json' } : {}),
      origin: base, ...headers,
    }, body: body ? form ? new URLSearchParams(body).toString() : JSON.stringify(body) : undefined });
    const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: r.status, data, headers: r.headers };
  };
  async function user(index) {
    const b = { email: `mcp-${index}@test.invalid`, name: `MCP User ${index}`, password: randomBytes(24).toString('hex') };
    check((await request('/api/auth/register', { method: 'POST', body: b })).status, 201, 'register user');
    const login = await request('/api/auth/login', { method: 'POST', body: b }); check(login.status, 200, 'login');
    return { ...b, cookie: login.headers.get('set-cookie').split(';')[0] };
  }
  const a = await user('a'), b = await user('b');
  const meta = await request('/.well-known/oauth-authorization-server'); check(meta.status, 200, 'public server metadata');
  check(meta.data.code_challenge_methods_supported, ['S256'], 'PKCE mandatory');
  const unauth = await request('/api/mcp/personal', { method: 'POST', body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } });
  check(unauth.status, 401, 'personal endpoint requires bearer, not cookies');
  assert(unauth.headers.get('www-authenticate').includes('/.well-known/oauth-protected-resource/api/mcp/personal')); checks++;
  check((await request('/.well-known/oauth-protected-resource/api/mcp/personal')).data.resource, resource, 'resource metadata');
  check((await request('/api/mcp/personal', { cookie: a.cookie, method: 'POST', body: {} })).status, 401, 'cookie alone never authorizes MCP');
  check((await request('/api/oauth/register', { method: 'POST', body: { client_name: 'Unsafe', redirect_uris: ['http://evil.test/callback'] } })).status, 400, 'reject insecure redirect');
  const redirect = 'http://127.0.0.1:45219/callback';
  const registered = await request('/api/oauth/register', { method: 'POST', body: { client_name: 'Integration Assistant', redirect_uris: [redirect], token_endpoint_auth_method: 'none' } });
  check(registered.status, 201, 'dynamic client registration'); const client = registered.data.client_id;
  const fields = (verifier, scope = scopes) => ({ response_type: 'code', client_id: client, redirect_uri: redirect,
    resource, scope, state: 'state-' + randomUUID(), code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url') });
  const consent = async (scope = scopes, cookie = a.cookie) => {
    const verifier = randomBytes(32).toString('base64url'), params = fields(verifier, scope);
    const r = await request('/api/oauth/authorize?' + new URLSearchParams(params), { cookie }); check(r.status, 200, 'prepare consent');
    return { verifier, params, requestId: r.data.requestId };
  };
  const approve = async (pending, scope = pending.params.scope, cookie = a.cookie, workspaceIds = []) => {
    const r = await request('/api/oauth/authorize', { method: 'POST', cookie, body: { requestId: pending.requestId, scope, decision: 'allow', workspaceIds } });
    check(r.status, 200, 'explicit consent'); const target = new URL(r.data.redirect);
    check(target.searchParams.get('state'), pending.params.state, 'state preserved');
    return target.searchParams.get('code');
  };
  const exchange = (pending, code, extra = {}) => request('/api/oauth/token', { method: 'POST', form: true, body: { grant_type: 'authorization_code', client_id: client, redirect_uri: redirect, resource, code, code_verifier: pending.verifier, ...extra } });
  const authorize = async (scope = scopes, workspaceIds = []) => { const p = await consent(scope), code = await approve(p, scope, a.cookie, workspaceIds); const t = await exchange(p, code); check(t.status, 200, 'exchange code'); return t.data; };
  const mcp = async (token, name, args = {}, method = 'tools/call') => {
    const r = await request('/api/mcp/personal', { method: 'POST', token, headers: { accept: 'application/json, text/event-stream' }, body: { jsonrpc: '2.0', id: 1, method, params: method === 'tools/call' ? { name, arguments: args } : {} } });
    if (r.status === 200 && r.data.result?.content && !r.data.result.isError) r.result = JSON.parse(r.data.result.content[0].text);
    return r;
  };
  const p = await consent();
  const page = await request('/oauth/authorize?' + new URLSearchParams(p.params), { cookie: a.cookie });
  check(page.status, 200, 'consent page accessible after login');
  check(page.headers.get('x-frame-options'), 'DENY', 'consent clickjacking protection');
  check(page.headers.get('referrer-policy'), 'no-referrer', 'consent referrer protection');
  const loginRedirect = await request('/oauth/authorize?' + new URLSearchParams(p.params));
  check(loginRedirect.status, 307, 'consent requires Axly login');
  assert(new URL(loginRedirect.headers.get('location'), base).searchParams.get('next').startsWith('/oauth/authorize?')); checks++;
  check((await request('/api/oauth/authorize', { method: 'POST', cookie: b.cookie, body: { requestId: p.requestId, decision: 'allow', scope: scopes } })).status, 400, 'consent binds user and session');
  check((await request('/api/oauth/authorize', { method: 'POST', cookie: a.cookie, headers: { origin: 'https://evil.test' }, body: { requestId: p.requestId, decision: 'allow', scope: scopes } })).status, 403, 'consent CSRF');
  const code = await approve(p, 'prompts:read');
  check((await exchange(p, code, { code_verifier: randomBytes(32).toString('base64url') })).status, 400, 'reject wrong PKCE');
  check((await exchange(p, code, { resource: base + '/api/mcp' })).status, 400, 'reject wrong audience');
  check((await exchange(p, code, { redirect_uri: 'https://evil.test/callback' })).status, 400, 'token redirect binding');
  const token = (await exchange(p, code)).data;
  check(token.scope, 'prompts:read', 'consent can reduce scopes');
  check((await mcp(token.access_token, 'list_my_favorites')).status, 403, 'scope enforced');
  const advertised = await mcp(token.access_token, '', {}, 'tools/list');
  check(advertised.data.result.tools.map(t => t.name), ['list_categories', 'list_my_prompts', 'get_my_prompt'], 'list only authorized tools');
  check((await exchange(p, code)).status, 400, 'one-time code');
  check((await mcp(token.access_token, 'list_my_prompts')).status, 401, 'code replay revokes its grant');
  const deny = await consent();
  const denied = await request('/api/oauth/authorize', { method: 'POST', cookie: a.cookie, body: { requestId: deny.requestId, decision: 'deny' } });
  check(new URL(denied.data.redirect).searchParams.get('error'), 'access_denied', 'consent denial');
  const reduced = await consent('prompts:read');
  check((await request('/api/oauth/authorize', { method: 'POST', cookie: a.cookie, body: { requestId: reduced.requestId, decision: 'allow', scope: scopes } })).status, 400, 'no scope escalation');
  const expiredConsent = await consent();
  await pool.query('UPDATE internal_oauth_requests SET expires_at=$1 WHERE id_hash=$2', ['2000-01-01T00:00:00.000Z', hash(expiredConsent.requestId)]);
  check((await request('/api/oauth/authorize', { method: 'POST', cookie: a.cookie, body: { requestId: expiredConsent.requestId, decision: 'allow', scope: scopes } })).status, 400, 'consent expires');
  const expiredCode = await consent(); const deadCode = await approve(expiredCode);
  await pool.query('UPDATE internal_oauth_codes SET expires_at=$1 WHERE code_hash=$2', ['2000-01-01T00:00:00.000Z', hash(deadCode)]);
  check((await exchange(expiredCode, deadCode)).status, 400, 'code expires');
  const raced = await consent('prompts:read'), racedCode = await approve(raced);
  const race = await Promise.all([exchange(raced, racedCode), exchange(raced, racedCode)]);
  check(race.map(r => r.status).sort(), [200, 400], 'concurrent exchanges yield one token');
  check((await mcp(race.find(r => r.status === 200).data.access_token, 'list_my_prompts')).status, 401, 'concurrent replay revokes issued token');
  check((await request('/api/oauth/authorize?' + new URLSearchParams({ ...fields(randomBytes(32).toString('base64url')), redirect_uri: 'https://evil.test/callback' }), { cookie: a.cookie })).status, 400, 'exact registered redirect');
  check((await request('/api/oauth/authorize?' + new URLSearchParams({ ...fields(randomBytes(32).toString('base64url')), code_challenge_method: 'plain' }), { cookie: a.cookie })).status, 400, 'reject plain PKCE');
  const ids = { public: randomUUID(), private: randomUUID(), draft: randomUUID(), other: randomUUID() };
  for (const [kind, id] of Object.entries(ids)) await pool.query('INSERT INTO prompts (id,title,body,author_email,author_name,status,visibility) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [id, kind, 'Private fixture ' + kind, kind === 'other' ? b.email : a.email, 'Test author', kind === 'draft' ? 'draft' : 'published', kind === 'private' || kind === 'other' ? 'private' : 'team']);
  const col = randomUUID(), otherCol = randomUUID();
  for (const [id, owner] of [[col, a], [otherCol, b]]) await pool.query('INSERT INTO collections (id,name,owner_email,owner_name,is_shared) VALUES ($1,$2,$3,$4,false)', [id, 'Personal collection', owner.email, owner.name]);
  for (const id of Object.values(ids)) {
    await pool.query('INSERT INTO favorites (prompt_id,user_email) VALUES ($1,$2)', [id, a.email]);
    await pool.query('INSERT INTO collection_prompts (collection_id,prompt_id) VALUES ($1,$2)', [col, id]);
  }
  const normal = await authorize('prompts:read favorites:read collections:read');
  const mine = await mcp(normal.access_token, 'list_my_prompts'); check(mine.result.prompts.map(p => p.id), [ids.public], 'no private or drafts without private scope');
  check((await mcp(normal.access_token, 'get_my_prompt', { id: ids.private })).result.found, false, 'direct private URL protected');
  check((await mcp(normal.access_token, 'list_my_favorites')).result.prompts.map(p => p.id), [ids.public], 'favorites filter restricted parents');
  check((await mcp(normal.access_token, 'get_my_collection', { id: col })).result.prompts.map(p => p.id), [ids.public], 'collection children inherit restrictions');
  check((await mcp(normal.access_token, 'get_my_collection', { id: otherCol })).result.found, false, 'other collection inaccessible');
  check((await mcp(normal.access_token, 'list_my_collections')).result.collections.map(c => c.id), [col], 'only own collections');
  const full = await authorize();
  const all = await mcp(full.access_token, 'list_my_prompts'); check(all.result.prompts.length, 3, 'explicit private scope includes own private and draft');
  const firstPage = await mcp(full.access_token, 'list_my_prompts', { limit: 1 });
  const secondPage = await mcp(full.access_token, 'list_my_prompts', { limit: 1, cursor: firstPage.result.nextCursor });
  check(firstPage.result.prompts.length, 1, 'bounded personal page');
  assert(firstPage.result.prompts[0].id !== secondPage.result.prompts[0].id); checks++;
  assert(!JSON.stringify(all.result).includes(a.email)); checks++;
  check((await mcp(full.access_token, 'get_my_prompt', { id: ids.other })).result.found, false, 'never other author private');
  check((await mcp(full.access_token, 'list_my_favorites')).result.prompts.length, 3, 'private scope never grants other private favorites');
  check((await mcp(full.access_token, 'get_my_collection', { id: col })).result.prompts.length, 3, 'private scope filters collection children');
  const connections = await request('/api/oauth/connections', { cookie: a.cookie }); check(connections.status, 200, 'list connected assistants');
  assert(!JSON.stringify(connections.data).includes(full.access_token)); checks++;
  assert(!JSON.stringify(connections.data).includes('password_hash') && !JSON.stringify(connections.data).includes('credential_hash')); checks++;
  if (restart) { await restart(); check((await mcp(full.access_token, 'list_my_prompts')).status, 200, 'delegated access persists across restart'); }
  const grant = (await pool.query('SELECT grant_id FROM internal_oauth_tokens WHERE token_hash=$1', [hash(full.access_token)])).rows[0].grant_id;
  check((await request('/api/oauth/connections', { method: 'DELETE', cookie: b.cookie, body: { id: grant } })).status, 200, 'other user revocation opaque');
  check((await mcp(full.access_token, 'list_my_prompts')).status, 200, 'other user cannot revoke');
  await request('/api/oauth/connections', { method: 'DELETE', cookie: a.cookie, body: { id: grant } });
  check((await mcp(full.access_token, 'list_my_prompts')).status, 401, 'user revocation immediate');
  check((await request('/api/oauth/token', { method: 'POST', form: true, body: { grant_type: 'refresh_token', client_id: client, resource, refresh_token: full.refresh_token } })).status, 400, 'refresh also revoked');
  const rotating = await authorize('prompts:read');
  const refreshBody = { grant_type: 'refresh_token', client_id: client, resource, refresh_token: rotating.refresh_token };
  const fresh = await request('/api/oauth/token', { method: 'POST', form: true, body: refreshBody }); check(fresh.status, 200, 'refresh rotates');
  check((await mcp(fresh.data.access_token, 'list_my_prompts')).status, 200, 'rotated token works');
  check((await request('/api/oauth/token', { method: 'POST', form: true, body: refreshBody })).status, 400, 'refresh replay detected');
  check((await mcp(fresh.data.access_token, 'list_my_prompts')).status, 401, 'refresh replay revokes family');
  const expired = await authorize('prompts:read');
  await pool.query('UPDATE internal_oauth_tokens SET expires_at=$1 WHERE token_hash=$2', ['2000-01-01T00:00:00.000Z', hash(expired.access_token)]);
  check((await mcp(expired.access_token, 'list_my_prompts')).status, 401, 'access token expiry');
  const revoke = await authorize('prompts:read');
  check((await request('/api/oauth/revoke', { method: 'POST', form: true, body: { client_id: client, token: revoke.access_token } })).status, 200, 'RFC revocation');
  check((await mcp(revoke.access_token, 'list_my_prompts')).status, 401, 'RFC revocation effective');
  const disabled = await authorize('prompts:read');
  const uid = (await pool.query('SELECT id FROM internal_users WHERE email=$1', [a.email])).rows[0].id;
  await pool.query("UPDATE internal_user_state SET status='suspended' WHERE user_id=$1", [uid]);
  check((await mcp(disabled.access_token, 'list_my_prompts')).status, 401, 'suspended user rejected');
  await pool.query("UPDATE internal_user_state SET status='active' WHERE user_id=$1", [uid]);
  await require('./mcp-writes-teams-suite.cjs')({ base, pool, request, mcp, consent, approve, exchange, authorize, a, b, check });
  await require('./mcp-categories-suite.cjs')({ pool, request, mcp, consent, approve, exchange, authorize, a, b, check });
  const password = await authorize('prompts:read');
  await pool.query("UPDATE internal_users SET password_hash='changed-test-credential' WHERE id=$1", [uid]);
  check((await mcp(password.access_token, 'list_my_prompts')).status, 401, 'password reset invalidates delegated access');
  check((await request('/api/oauth/connections', { cookie: a.cookie })).data.connections.every(c => c.invalidated), true, 'settings show invalidated connections');
  const publicTools = await request('/api/mcp', { method: 'POST', headers: { accept: 'application/json, text/event-stream' }, body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } });
  check(publicTools.data.result.tools.length, 5, 'public MCP unchanged');
  return { checks };
};
