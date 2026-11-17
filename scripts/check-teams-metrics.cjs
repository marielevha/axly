const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { randomBytes } = require('node:crypto');
const base = process.env.TEST_URL || 'http://localhost:3100';
async function main() {
  assert.equal(process.env.SQLITE_PATH, '.tools/integration.sqlite');
  assert.equal((await fetch(base + '/api/auth/register')).headers.get('x-axly-integration'), '1');
  const state = JSON.parse(readFileSync('.tools/teams-test-state.json', 'utf8'));
  async function call(path, body, cookie = state.cookie, expected = 200) {
    const response = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { Origin: base, Cookie: cookie, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const data = await response.json(); assert.equal(response.status, expected, JSON.stringify(data));
    return { data, cookie: response.headers.get('set-cookie')?.split(';')[0] };
  }
  const scope = '/api/w/' + state.a.slug;
  const before = (await call('/api/top')).data;
  const publicBadges = (await call('/api/badges')).data;
  for (const rating of [3, 4, 5]) {
    const email = `review-${randomBytes(8).toString('hex')}@test.invalid`, password = randomBytes(24).toString('hex');
    await call('/api/auth/register', { email, name: 'Reviewer', password }, '', 201);
    const user = await call('/api/auth/login', { email, password }, '');
    const invitation = (await call('/api/workspaces/' + state.a.slug, { action: 'invite', email, role: 'contributor' })).data;
    await call('/api/invitations/' + invitation.invitationLink.split('/').pop(), {}, user.cookie);
    await call(scope + '/prompts/' + state.secretId + '/reviews', { rating, comment: 'Workspace-only rating' }, user.cookie);
  }
  const top = (await call(scope + '/top')).data.top;
  const ranked = top.find(item => item.prompt.id === state.secretId);
  assert.ok(ranked, 'Three reviews make the private prompt eligible');
  assert.equal(ranked.prompt.reviewCount, 3);
  assert.ok(Math.abs(ranked.prompt.score - 4) < 0.0001, 'Bayesian weighting remains scoped: R=C=4');
  assert.deepEqual((await call('/api/top')).data, before);
  assert.equal((await call('/api/w/' + state.b.slug + '/top')).data.top.length, 0);
  const created = (await call(scope + '/studio/badges', {
    name: 'Private test contributor',
    tree: { type: 'group', id: 'root', op: 'AND', children: [{ type: 'condition', id: 'count', metric: 'prompts_published', operator: 'gte', value: 1, params: {} }] },
  }, undefined, 201)).data.badge;
  const activated = (await call(scope + '/studio/badges/' + created.id + '/status', { status: 'active' })).data;
  assert.ok(activated.awarded >= 1, 'Private rules award eligible organization members');
  assert.ok(!JSON.stringify((await call('/api/badges')).data).includes(created.id));
  assert.equal((await call('/api/w/' + state.b.slug + '/studio/badges')).data.badges.length, 0);
  assert.deepEqual((await call('/api/badges')).data, publicBadges);
  console.log('Scoped weighted scores, minimum review count, independent podiums and private/public badge awards: PASS');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
