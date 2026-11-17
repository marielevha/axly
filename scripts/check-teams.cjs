const assert = require('node:assert/strict');
const { randomBytes, createHash } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const base = process.env.TEST_URL || 'http://localhost:3100';
async function request(path, { cookie, body, method = body ? 'POST' : 'GET' } = {}) {
  const response = await fetch(base + path, { method, redirect: 'manual', headers: { Origin: base, ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  let data; try { data = await response.json(); } catch { data = {}; }
  return { status: response.status, data, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}
function expect(result, status) { assert.equal(result.status, status, JSON.stringify(result.data).slice(0, 500)); return result.data; }
async function account(prefix) {
  const email = `${prefix.toLowerCase().replaceAll(' ', '-')}-${Date.now()}-${randomBytes(3).toString('hex')}@test.invalid`, password = randomBytes(24).toString('hex');
  expect(await request('/api/auth/register', { body: { email, password, name: prefix } }), 201);
  const login = await request('/api/auth/login', { body: { email, password } }); expect(login, 200);
  return { email, cookie: login.cookie, password };
}
async function main() {
  assert.equal(process.env.SQLITE_PATH, '.tools/integration.sqlite');
  const bootstrap = await fetch(base + '/api/auth/register'); assert.equal(bootstrap.headers.get('x-axly-integration'), '1');
  const owner = await account('Company Owner'), colleague = await account('Colleague'), other = await account('Second Company'), viewer = await account('Viewer');
  const meBefore = expect(await request('/api/me', { cookie: owner.cookie }), 200);
  assert.equal(meBefore.role, 'Contributeur');
  const communityBefore = expect(await request('/api/prompts'), 200).prompts.map(prompt => prompt.id).sort();
  const a = expect(await request('/api/workspaces', { cookie: owner.cookie, body: { name: 'Company A', slug: 'company-a-' + Date.now(), plan: 'team' } }), 201).workspace;
  const b = expect(await request('/api/workspaces', { cookie: owner.cookie, body: { name: 'Company B', slug: 'company-b-' + Date.now(), plan: 'business' } }), 201).workspace;
  const root = `/api/w/${a.slug}`, second = `/api/w/${b.slug}`;
  async function invite(workspace, person, role = 'contributor') {
    const invitation = expect(await request(`/api/workspaces/${workspace.slug}`, { cookie: owner.cookie, body: { action: 'invite', email: person.email, role } }), 200);
    const token = new URL(invitation.invitationLink).pathname.split('/').pop();
    expect(await request(`/api/invitations/${token}`, { cookie: person.cookie, body: {} }), 200);
    expect(await request(`/api/invitations/${token}`, { cookie: person.cookie, body: {} }), 410);
  }
  await invite(a, colleague); await invite(b, other); await invite(a, viewer, 'viewer');
  expect(await request(root + '/me', { cookie: owner.cookie }), 200);
  expect(await request(second + '/me', { cookie: owner.cookie }), 200);
  assert.equal(expect(await request(root + '/prompts', { cookie: owner.cookie }), 200).prompts.length, 0);
  assert.equal(expect(await request(second + '/studio/badges', { cookie: owner.cookie }), 200).badges.length, 0);
  const secret = expect(await request(root + '/prompts', { cookie: owner.cookie, body: { title: 'Company A confidential playbook', body: 'Private professional information', status: 'published', visibility: 'team' } }), 201);
  expect(await request(root + '/prompts/' + secret.id, { cookie: colleague.cookie }), 200);
  expect(await request(root + '/prompts/' + secret.id, { cookie: other.cookie }), 404);
  expect(await request(second + '/prompts/' + secret.id, { cookie: owner.cookie }), 404);
  expect(await request('/api/prompts/' + secret.id, { cookie: owner.cookie }), 404);
  assert.deepEqual(expect(await request('/api/prompts'), 200).prompts.map(prompt => prompt.id).sort(), communityBefore);
  expect(await request(root + '/prompts', { cookie: viewer.cookie, body: { title: 'Forbidden', body: 'Viewer cannot publish' } }), 403);
  expect(await request('/api/accounts', { cookie: owner.cookie }), 403);
  expect(await request('/api/platform/organizations', { cookie: owner.cookie }), 403);
  const privatePrompt = expect(await request(root + '/prompts', { cookie: owner.cookie, body: { title: 'Author only', body: 'Private draft', status: 'published', visibility: 'private' } }), 201);
  expect(await request(root + '/prompts/' + privatePrompt.id, { cookie: colleague.cookie }), 404);
  expect(await request(root + '/prompts/' + privatePrompt.id + '/comments', { cookie: colleague.cookie }), 404);
  const overview = expect(await request(`/api/workspaces/${a.slug}`, { cookie: owner.cookie }), 200);
  const ownerId = overview.members.find(member => member.email === owner.email).user_id;
  const colleagueId = overview.members.find(member => member.email === colleague.email).user_id;
  expect(await request(`/api/workspaces/${a.slug}`, { cookie: owner.cookie, body: { action: 'team', name: 'Research', description: 'Private team' } }), 200);
  const team = expect(await request(`/api/workspaces/${a.slug}`, { cookie: owner.cookie }), 200).teams[0];
  expect(await request(`/api/workspaces/${a.slug}`, { cookie: owner.cookie, body: { action: 'team-members', teamId: team.id, userIds: [ownerId, colleagueId] } }), 200);
  const restricted = expect(await request(root + '/prompts', { cookie: owner.cookie, body: { title: 'Research only', body: 'Selected team', status: 'published', visibility: 'team', accessTeamId: team.id } }), 201);
  expect(await request(root + '/prompts/' + restricted.id, { cookie: colleague.cookie }), 200);
  expect(await request(root + '/prompts/' + restricted.id, { cookie: viewer.cookie }), 404);
  expect(await request(root + '/prompts/' + restricted.id + '/reviews', { cookie: viewer.cookie }), 404);
  expect(await request(`/api/workspaces/${a.slug}`, { cookie: owner.cookie, body: { action: 'team-members', teamId: team.id, userIds: [ownerId] } }), 200);
  expect(await request(root + '/prompts/' + restricted.id, { cookie: colleague.cookie }), 404);
  expect(await request(`/api/workspaces/${a.slug}`, { cookie: owner.cookie, body: { action: 'leave' } }), 400);
  expect(await request(`/api/workspaces/${a.slug}`, { cookie: owner.cookie, body: { action: 'member', userId: colleagueId, role: 'contributor', status: 'revoked' } }), 200);
  expect(await request(root + '/prompts', { cookie: colleague.cookie }), 404);
  expect(await request('/api/me', { cookie: colleague.cookie }), 200);
  const db = new DatabaseSync(process.env.SQLITE_PATH);
  const globalAdmin = db.prepare("SELECT id FROM internal_users WHERE role='Administrateur' LIMIT 1").get();
  const globalToken = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO internal_sessions (token_hash,user_id,expires_at) VALUES (?,?,?)').run(createHash('sha256').update(globalToken).digest('hex'), globalAdmin.id, new Date(Date.now() + 3600000).toISOString());
  const globalCookie = 'app_session=' + globalToken;
  expect(await request(root + '/prompts', { cookie: globalCookie }), 404);
  const platform = expect(await request('/api/platform/organizations', { cookie: globalCookie }), 200);
  assert.ok(platform.organizations.some(org => org.id === a.id));
  assert.ok(!JSON.stringify(platform).includes('Private professional information'));
  db.prepare("UPDATE subscriptions SET status='canceled' WHERE organization_id=?").run(b.id);
  expect(await request(second + '/prompts', { cookie: owner.cookie, body: { title: 'After cancel', body: 'No writes' } }), 402);
  expect(await request('/api/me', { cookie: owner.cookie }), 200);
  assert.equal(expect(await request('/api/me', { cookie: owner.cookie }), 200).role, meBefore.role);
  assert.deepEqual(expect(await request('/api/prompts'), 200).prompts.map(prompt => prompt.id).sort(), communityBefore);
  db.close();
  require('node:fs').writeFileSync('.tools/teams-test-state.json', JSON.stringify({ a, b, cookie: owner.cookie, globalCookie, colleagueCookie: colleague.cookie, secretId: secret.id, restrictedId: restricted.id }));
  console.log('Community preservation, workspaces, invitations, multi-membership, private/team boundaries, revocation, viewer, global admin isolation, cancellation: PASS');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
