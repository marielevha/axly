const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const { createHash } = require('node:crypto');
async function main() {
  const bootstrap = await fetch(base + '/api/auth/register');
  assert.equal(bootstrap.headers.get('x-axly-integration'), '1', 'The server must use the isolated integration database');
  const base = process.env.TEST_URL || 'http://localhost:3100';
  const info = await fetch(base + '/api/auth/register');
  assert.equal(info.headers.get('x-axly-integration'), '1', 'An isolated test server is required');
  const { cookie, promptId } = JSON.parse(readFileSync('.tools/integration-state.json', 'utf8'));
  const headers = { Cookie: cookie };
  assert.equal((await (await fetch(base + '/api/auth/session', { headers })).json()).authenticated, true);
  const prompt = await (await fetch(base + '/api/prompts/' + promptId, { headers })).json();
  assert.equal(prompt.prompt.body, 'Bonjour {nom}');
  const me = await (await fetch(base + '/api/me', { headers })).json();
  assert.equal(me.profile.team, 'SQLite Test');
  const db = new DatabaseSync('.tools/integration.sqlite');
  assert.ok(db.prepare('SELECT count(*) AS n FROM prompts').get().n > 10, 'Demo seeding completed');
  for (const user of db.prepare('SELECT password_hash FROM internal_users').all()) assert.match(user.password_hash, /^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/);
  const token = cookie.split('=')[1];
  const hash = createHash('sha256').update(token).digest('hex');
  assert.notEqual(hash, token);
  db.prepare('UPDATE internal_sessions SET expires_at=? WHERE token_hash=?').run('2000-01-01T00:00:00.000Z', hash);
  db.close();
  assert.equal((await (await fetch(base + '/api/auth/session', { headers })).json()).authenticated, false);
  console.log('Data and session persistence after restart, password hashes, expired sessions: PASS');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
