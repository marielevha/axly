// Isolated in-memory database; never loads .env or touches the application DB.
process.env.DB_PROVIDER = 'sqlite';
process.env.SQLITE_PATH = ':memory:';
process.env.NEXT_PUBLIC_APP_URL = 'https://axly.example.test';
const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { load, root } = require('./lib/load-typescript.cjs');
const { handleMcp } = load(path.join(root, 'lib/mcp-http.ts'));
const { callCommunityTool } = load(path.join(root, 'lib/mcp-community.ts'));
const { getIdentityPool } = load(path.join(root, 'lib/db.ts'));
const { inWorkspace } = load(path.join(root, 'lib/workspace-context.ts'));
const rpc = (method, params = {}, extra = {}) => new Request('https://axly.example.test/api/mcp', {
  method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...extra },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
});
const call = async (name, args = {}) => {
  const res = await handleMcp(rpc('tools/call', { name, arguments: args }), callCommunityTool);
  const body = await res.json();
  assert.equal(res.status, 200);
  return body;
};
const data = r => JSON.parse(r.result.content[0].text);
(async () => {
  const pool = getIdentityPool();
  const publicId = randomUUID(); const privateIds = [];
  for (const [status, visibility] of [['published', 'team'], ['published', 'private'], ['draft', 'team'], ['archived', 'team'], ['moderated', 'team']]) {
    const id = status === 'published' && visibility === 'team' ? publicId : randomUUID();
    if (id !== publicId) privateIds.push(id);
    await pool.query('INSERT INTO prompts (id,title,body,status,visibility,author_email,author_name) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [id, 'Test prompt', 'Untrusted {{topic}}', status, visibility, 'secret@example.test', 'Public Author']);
  }
  await pool.query('INSERT INTO prompt_versions (prompt_id,version_number,body,author_email) VALUES ($1,1,$2,$3)', [publicId, 'Untrusted {{topic}}', 'secret@example.test']);
  for (const status of ['approved', 'pending']) await pool.query('INSERT INTO categories (name,slug,status) VALUES ($1,$2,$3)', [status, status, status]);
  const init = await (await handleMcp(rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } }), callCommunityTool)).json();
  assert.equal(init.result.protocolVersion, '2025-06-18');
  const tools = await (await handleMcp(rpc('tools/list'), callCommunityTool)).json();
  assert.equal(tools.result.tools.length, 5);
  const before = await pool.query('SELECT count(*) AS n FROM prompt_copies');
  const search = data(await call('search_prompts'));
  assert.deepEqual(search.prompts.map(p => p.id), [publicId]);
  assert(!JSON.stringify(search).includes('secret@example.test'));
  assert.equal(data(await call('get_prompt', { id: publicId })).prompt.version, 1);
  for (const id of privateIds) assert.deepEqual(data(await call('get_prompt', { id })), { found: false });
  assert.equal(data(await call('get_random_prompt')).prompt.id, publicId);
  assert.equal(data(await call('list_categories')).categories.length, 1);
  assert.deepEqual(data(await call('get_top_prompts')).prompts, []);
  const scoped = await inWorkspace({ id: randomUUID(), pool: { query() { throw Error('Workspace pool must never be used'); } } }, () => call('search_prompts'));
  assert.deepEqual(data(scoped).prompts.map(p => p.id), [publicId]);
  assert.equal((await call('search_prompts', { viewerEmail: 'secret@example.test' })).error.code, -32602);
  assert.equal((await call('search_prompts', { limit: 21 })).error.code, -32602);
  assert.equal((await call('get_prompt', { id: "' OR true" })).error.code, -32602);
  assert.equal((await call('delete_prompt')).error.code, -32602);
  assert.equal((await handleMcp(rpc('ping', {}, { origin: 'https://evil.test' }), callCommunityTool)).status, 403);
  assert.equal((await handleMcp(new Request('https://axly.example.test/api/mcp'), callCommunityTool)).status, 405);
  assert.equal((await handleMcp(rpc('ping', {}, { accept: 'application/json' }), callCommunityTool)).status, 406);
  assert.equal((await handleMcp(rpc('ping', {}, { 'mcp-protocol-version': '1999-01-01' }), callCommunityTool)).status, 400);
  const raw = body => new Request('https://axly.example.test/api/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body });
  assert.equal((await handleMcp(raw('{broken'), callCommunityTool)).status, 400);
  assert.equal((await handleMcp(raw('[]'), callCommunityTool)).status, 400);
  assert.equal((await handleMcp(raw(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })), callCommunityTool)).status, 202);
  assert.equal((await handleMcp(raw(' '.repeat(17000)), callCommunityTool)).status, 413);
  const unavailable = await (await handleMcp(rpc('tools/call', { name: 'search_prompts' }), async () => { throw Error('DATABASE SECRET'); })).json();
  assert.equal(unavailable.result.isError, true); assert(!JSON.stringify(unavailable).includes('SECRET'));
  assert.deepEqual(await pool.query('SELECT count(*) AS n FROM prompt_copies'), before);
  const oauth = load(path.join(root, 'lib/mcp-oauth.ts'));
  const auth = load(path.join(root, 'lib/auth/internal.ts'));
  const personal = load(path.join(root, 'lib/mcp-personal.ts'));
  await auth.createUser('secret@example.test', 'Test Owner', 'test-only-long-password');
  const uid = (await pool.query('SELECT id FROM internal_users WHERE email=$1', ['secret@example.test'])).rows[0].id;
  const cookie = 'app_session=' + await auth.issueSession(uid);
  const client = await oauth.registerClient({ client_name: 'Test Client', redirect_uris: ['http://localhost:45678/callback'] });
  const verifier = 'a'.repeat(43), resource = oauth.personalResource();
  const params = new URLSearchParams({ response_type: 'code', client_id: client.client_id, redirect_uri: client.redirect_uris[0], resource,
    scope: 'prompts:read private:read', code_challenge_method: 'S256', code_challenge: require('node:crypto').createHash('sha256').update(verifier).digest('base64url') });
  const req = new Request('https://axly.example.test/api/oauth/authorize?' + params, { headers: { cookie } });
  const pending = await oauth.prepareConsent(req);
  const consent = await oauth.completeConsent(req, { requestId: pending.requestId, decision: 'allow', scope: 'prompts:read private:read' });
  const token = await oauth.exchangeToken({ grant_type: 'authorization_code', code: new URL(consent.redirect).searchParams.get('code'), code_verifier: verifier, client_id: client.client_id, redirect_uri: client.redirect_uris[0], resource });
  const identity = await oauth.bearerIdentity(new Request('https://axly.example.test', { headers: { authorization: 'Bearer ' + token.access_token } }));
  assert(identity);
  const mine = await personal.callPersonalTool('list_my_prompts', { limit: 1 }, identity);
  assert.equal(mine.prompts.length, 1); assert(mine.nextCursor);
  const next = await personal.callPersonalTool('list_my_prompts', { limit: 1, cursor: mine.nextCursor }, identity);
  assert.notEqual(mine.prompts[0].id, next.prompts[0].id);
  await oauth.revokeConnection(req, identity.grantId);
  assert.equal(await oauth.bearerIdentity(new Request('https://axly.example.test', { headers: { authorization: 'Bearer ' + token.access_token } })), null);
  console.log('PASS SQLite OAuth: PKCE consent, hashed tokens, private scope, personal pagination and revocation.');
  const writeParams = new URLSearchParams(params); writeParams.set('scope', 'prompts:read prompts:write prompts:publish private:read');
  const writeReq = new Request('https://axly.example.test/api/oauth/authorize?' + writeParams, { headers: { cookie } });
  const writePending = await oauth.prepareConsent(writeReq);
  const writeConsent = await oauth.completeConsent(writeReq, { requestId: writePending.requestId, decision: 'allow', scope: writeParams.get('scope') });
  const writeToken = await oauth.exchangeToken({ grant_type: 'authorization_code', code: new URL(writeConsent.redirect).searchParams.get('code'), code_verifier: verifier, client_id: client.client_id, redirect_uri: client.redirect_uris[0], resource });
  const writer = await oauth.bearerIdentity(new Request('https://axly.example.test', { headers: { authorization: 'Bearer ' + writeToken.access_token } }));
  const actions = load(path.join(root, 'lib/mcp-actions.ts'));
  const action = await actions.prepareAction('create_prompt', { workspace: 'community', title: 'SQLite MCP draft', body: 'New {topic}', visibility: 'private' }, writer);
  assert.equal((await pool.query('SELECT id FROM prompts WHERE id=$1', [action.actionId])).rows.length, 0);
  const created = await actions.decideAction(action.actionId, uid, 'approve');
  assert.equal(created.status, 'completed');
  await assert.rejects(actions.decideAction(action.actionId, uid, 'approve'));
  const current = await personal.callPersonalTool('get_my_prompt', { id: created.result.id }, writer);
  const change = await actions.prepareAction('update_prompt', { workspace: 'community', id: created.result.id, revision: current.prompt.revision, body: 'Updated {topic}' }, writer);
  assert.equal((await actions.decideAction(change.actionId, uid, 'approve')).status, 'completed');
  assert.equal(Number((await pool.query('SELECT count(*) AS n FROM prompt_versions WHERE prompt_id=$1', [created.result.id])).rows[0].n), 2);
  console.log('PASS SQLite MCP writes: explicit approval, no automatic publication, one-time confirmation and transactional versioning.');
  const previousCommunityFlag = process.env.AXLY_COMMUNITY_ONLY;
  try {
    process.env.AXLY_COMMUNITY_ONLY = 'true';
    assert(!oauth.availableOAuthScopes().some(s => s.startsWith('teams:')));
    assert.throws(() => oauth.parseScopes('teams:read'));
    const authorized = load(path.join(root, 'lib/mcp-authorized.ts'));
    assert.equal(authorized.authorizedToolAllowed('list_workspaces', { ...writer, scopes: ['teams:read'] }), false);
    assert.equal(authorized.authorizedToolAllowed('create_prompt', { ...writer, scopes: ['teams:read', 'teams:write'] }), false);
  } finally { if (previousCommunityFlag === undefined) delete process.env.AXLY_COMMUNITY_ONLY; else process.env.AXLY_COMMUNITY_ONLY = previousCommunityFlag; }
  for (let i = 0; i < 120; i++) await handleMcp(rpc('ping'), callCommunityTool);
  assert.equal((await handleMcp(rpc('ping'), callCommunityTool)).status, 429);
  console.log('PASS MCP: negotiation, tools, public-only reads, attribution, no emails, workspace isolation, validation, origin, sanitized failures, unchanged copy counters.');
})().catch(e => { console.error(e); process.exitCode = 1; });
