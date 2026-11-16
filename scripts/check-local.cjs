const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const base = process.env.TEST_URL || 'http://localhost:3100';
async function request(path, { cookie, body, origin = base, method = body ? 'POST' : 'GET' } = {}) {
  const response = await fetch(base + path, { method, redirect: 'manual', headers: {
    Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}),
  }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const text = await response.text();
  let data; try { data = JSON.parse(text); } catch { data = text.slice(0, 200); }
  return { status: response.status, data, testDatabase: response.headers.get('x-axly-integration'), cookie: response.headers.get('set-cookie')?.split(';')[0] };
}
async function main() {
  if (process.env.SQLITE_PATH !== '.tools/integration.sqlite') throw new Error('Run only against a server started with SQLITE_PATH=.tools/integration.sqlite');
  assert.equal((await request('/api/auth/register')).testDatabase, '1', 'The server must use the isolated integration database');
  const { DatabaseSync } = require('node:sqlite');
  const database = new DatabaseSync(process.env.SQLITE_PATH);
  database.exec('PRAGMA foreign_keys=OFF; BEGIN;');
  for (const { name } of database.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()) {
    database.exec('DELETE FROM "' + name.replaceAll('"', '""') + '"');
  }
  database.exec('COMMIT;');
  database.close();
  assert.equal((await request('/api/prompts')).status, 401);
  const password = randomBytes(24).toString('hex');
  const email = 'admin-' + Date.now() + '@test.invalid';
  assert.equal((await request('/api/auth/register', { body: { email, name: 'Test Admin', password }, origin: 'https://other.invalid' })).status, 403);
  const registered = await request('/api/auth/register', { body: { email, name: 'Test Admin', password } });
  assert.equal(registered.status, 201, JSON.stringify(registered.data));
  assert.equal((await request('/api/auth/login', { body: { email, password: 'incorrect-password' } })).status, 401);
  const login = await request('/api/auth/login', { body: { email, password } });
  assert.equal(login.status, 200, JSON.stringify(login.data));
  assert.ok(login.cookie);
  const cookie = login.cookie;
  assert.equal((await request('/api/auth/session', { cookie })).data.authenticated, true);
  for (const path of ['/api/me', '/api/prompts', '/api/categories', '/api/ai-models', '/api/stats', '/api/community', '/api/collections', '/api/badges', '/api/challenges', '/api/analytics', '/api/studio/dashboard']) {
    const result = await request(path, { cookie });
    console.log(path, result.status);
    assert.equal(result.status, 200, JSON.stringify(result.data).slice(0, 400));
    if (path === '/api/me') assert.equal(result.data.role, 'Administrateur');
  }
  const created = await request('/api/prompts', { cookie, body: { title: 'SQLite integration prompt', description: 'Validation', body: 'Bonjour {nom}', status: 'published', visibility: 'team', tags: ['test'], aiModel: 'Any model', difficulty: 'Beginner' } });
  console.log('create prompt', created.status, JSON.stringify(created.data).slice(0, 300));
  assert.ok([200, 201].includes(created.status));
  const secondEmail = 'member-' + Date.now() + '@test.invalid';
  assert.equal((await request('/api/auth/register', { body: { email: secondEmail, name: 'Test Member', password } })).status, 201);
  let member = await request('/api/auth/login', { body: { email: secondEmail, password } });
  assert.equal((await request('/api/me', { cookie: member.cookie })).data.role, 'Contributeur');
  assert.equal((await request('/api/analytics', { cookie: member.cookie })).status, 403);
  assert.equal((await request('/api/accounts', { cookie: member.cookie })).status, 403);
  const accounts = await request('/api/accounts', { cookie });
  assert.equal(accounts.status, 200);
  const memberId = accounts.data.users.find(user => user.email === secondEmail).id;
  assert.equal((await request('/api/accounts', { cookie, method: 'PATCH', body: { id: accounts.data.currentUserId, role: 'Contributeur' } })).status, 400);
  assert.equal((await request('/api/accounts', { cookie, method: 'PATCH', body: { id: memberId, role: 'Modérateur' } })).status, 200);
  assert.equal((await request('/api/auth/session', { cookie: member.cookie })).data.authenticated, false);
  member = await request('/api/auth/login', { body: { email: secondEmail, password } });
  assert.equal((await request('/api/me', { cookie: member.cookie })).data.role, 'Modérateur');
  const managedEmail = 'managed-' + Date.now() + '@test.invalid';
  assert.equal((await request('/api/accounts', { cookie: member.cookie, body: { name: 'Forbidden', email: managedEmail, role: 'Administrateur', password } })).status, 403);
  const managed = await request('/api/accounts', { cookie, body: { name: 'Managed User', email: managedEmail, role: 'Contributeur', password } });
  assert.equal(managed.status, 201, JSON.stringify(managed.data));
  assert.equal((await request('/api/accounts', { cookie, body: { name: 'Duplicate', email: managedEmail, role: 'Contributeur', password } })).status, 409);
  let managedLogin = await request('/api/auth/login', { body: { email: managedEmail, password } });
  assert.equal(managedLogin.status, 200);
  assert.equal((await request('/api/accounts', { cookie, method: 'PATCH', body: { id: managed.data.id, action: 'update', name: 'Updated Member', role: 'Contributeur' } })).status, 200);
  const owned = await request('/api/prompts', { cookie: managedLogin.cookie, body: { title: 'Keep contributions', body: 'A real contribution', status: 'published' } });
  assert.equal(owned.status, 201);
  assert.equal((await request('/api/accounts', { cookie, method: 'PATCH', body: { id: accounts.data.currentUserId, action: 'suspend' } })).status, 400);
  assert.equal((await request('/api/accounts', { cookie, method: 'PATCH', body: { id: managed.data.id, action: 'suspend' } })).status, 200);
  assert.equal((await request('/api/auth/session', { cookie: managedLogin.cookie })).data.authenticated, false);
  assert.equal((await request('/api/auth/login', { body: { email: managedEmail, password } })).status, 401);
  assert.equal((await request('/api/prompts/' + owned.data.id, { cookie })).status, 200);
  assert.equal((await request('/api/accounts', { cookie, method: 'PATCH', body: { id: managed.data.id, action: 'activate' } })).status, 200);
  managedLogin = await request('/api/auth/login', { body: { email: managedEmail, password } });
  assert.equal(managedLogin.status, 200);
  const nextPassword = randomBytes(24).toString('hex');
  assert.equal((await request('/api/accounts', { cookie, method: 'PATCH', body: { id: managed.data.id, action: 'reset-password', password: nextPassword } })).status, 200);
  assert.equal((await request('/api/auth/session', { cookie: managedLogin.cookie })).data.authenticated, false);
  assert.equal((await request('/api/auth/login', { body: { email: managedEmail, password } })).status, 401);
  managedLogin = await request('/api/auth/login', { body: { email: managedEmail, password: nextPassword } });
  assert.equal(managedLogin.status, 200);
  assert.equal((await request('/api/accounts', { cookie, method: 'PATCH', body: { id: managed.data.id, action: 'revoke-sessions' } })).status, 200);
  assert.equal((await request('/api/auth/session', { cookie: managedLogin.cookie })).data.authenticated, false);
  const audit = (await request('/api/accounts', { cookie })).data;
  assert.ok(audit.events.length >= 7);
  assert.ok(!JSON.stringify(audit).includes(nextPassword));
  assert.ok(!JSON.stringify(audit).includes('scrypt:'));
  console.log('Account creation, editing, suspension, reactivation, password reset, session revocation and audit: PASS');
  const promptId = created.data.id;
  assert.equal((await request('/api/prompts/' + promptId, { cookie })).data.prompt.body, 'Bonjour {nom}');
  assert.equal((await request('/api/prompts/' + promptId + '/reviews', { cookie: member.cookie, body: { rating: 4, comment: 'Très utile' } })).status, 200);
  const comment = await request('/api/prompts/' + promptId + '/comments', { cookie: member.cookie, body: { body: 'Un commentaire pour vérifier la persistance SQLite.' } });
  assert.ok([200, 201].includes(comment.status), JSON.stringify(comment.data));
  const thread = await request('/api/prompts/' + promptId + '/comments', { cookie });
  assert.equal(thread.status, 200, JSON.stringify(thread.data));
  const commentId = thread.data.comments[0].id;
  assert.equal((await request('/api/comments/' + commentId + '/react', { cookie, body: { emoji: '🔥' } })).status, 200);
  const reacted = await request('/api/prompts/' + promptId + '/comments', { cookie });
  assert.equal(reacted.data.comments[0].reactions[0].count, 1);
  assert.equal(reacted.data.comments[0].reactions[0].mine, true);
  assert.equal((await request('/api/prompts/' + promptId + '/favorite', { cookie: member.cookie, body: {} })).status, 200);
  assert.equal((await request('/api/prompts/' + promptId + '/copy', { cookie: member.cookie, body: {} })).status, 200);
  assert.equal((await request('/api/profile', { cookie: member.cookie, method: 'PATCH', body: { team: 'SQLite Test' } })).status, 200);
  assert.equal((await request('/api/auth/logout', { cookie })).status, 303);
  assert.equal((await request('/api/auth/session', { cookie })).data.authenticated, false);
  require('node:fs').writeFileSync('.tools/integration-state.json', JSON.stringify({ cookie: member.cookie, promptId }));
  console.log('Authentication, permissions, SQLite API checks: PASS');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
