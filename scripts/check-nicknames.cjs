const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
process.env.DB_PROVIDER = 'sqlite'; process.env.SQLITE_PATH = ':memory:';
const { load, root } = require('./lib/load-typescript.cjs');
const { getIdentityPool } = load(path.join(root, 'lib/db.ts'));
const availability = load(path.join(root, 'lib/nickname-availability.ts'));
const { validNickname } = load(path.join(root, 'lib/nicknames.ts'));
let user = { email: 'self@test.invalid', name: 'Self' };
function route(file, simulateRace = false) {
  const filename = path.join(root, file), mod = { exports: {} }, localRequire = require('node:module').createRequire(filename);
  const requireRoute = name => {
    if (name === '@/lib/server-user') return { getCurrentUser: async () => user, errText: (_req, key) => key };
    if (name === '@/lib/nickname-availability' && simulateRace) return { ...availability, nicknameAvailable: async () => true };
    return name.startsWith('@/') ? load(path.join(root, name.slice(2) + '.ts')) : localRequire(name);
  };
  new Function('require', 'module', 'exports', ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(requireRoute, mod, mod.exports);
  return mod.exports;
}
(async () => {
  const pool = getIdentityPool();
  for (const [email, nickname] of [['self@test.invalid', 'MyNickname'], ['other@test.invalid', 'Taken'], ['empty@test.invalid', null], ['another@test.invalid', null]]) await pool.query('INSERT INTO profiles(email,name,nickname) VALUES ($1,$2,$3)', [email, 'Profile', nickname]);
  const check = route('app/api/profile/nickname/route.ts').GET;
  const patch = route('app/api/profile/route.ts').PATCH;
  const req = value => new Request('https://axly.test/api/profile/nickname?nickname=' + encodeURIComponent(value));
  const save = (body, handler = patch) => handler(new Request('https://axly.test/api/profile', { method: 'PATCH', headers: { origin: 'https://axly.test', 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  assert.equal((await (await check(req(' mynickname '))).json()).available, true);
  assert.equal((await (await check(req(' tAkEn '))).json()).available, false);
  assert.equal((await (await check(req('Free'))).json()).available, true);
  assert.equal((await check(req('a'))).status, 400);
  assert.equal((await save({ nickname: 'Taken' })).status, 409);
  assert.equal((await save({ nickname: 'Free' })).status, 200);
  await assert.rejects(pool.query('UPDATE profiles SET nickname=$1 WHERE email=$2', [' fReE ', 'other@test.invalid']), availability.nicknameConflict);
  const racingPatch = route('app/api/profile/route.ts', true).PATCH;
  assert.equal((await save({ nickname: 'Taken', hideIdentity: true }, racingPatch)).status, 409);
  let own = (await pool.query('SELECT nickname,hide_identity FROM profiles WHERE email=$1', [user.email])).rows[0];
  assert.equal(own.nickname, 'Free'); assert(!own.hide_identity);
  const generatedResponse = await check(new Request('https://axly.test/api/profile/nickname?generate=1'));
  assert.equal(generatedResponse.headers.get('cache-control'), 'no-store');
  const generated = await generatedResponse.json(); assert(generated.available && validNickname(generated.nickname)); assert.equal((await save({ nickname: generated.nickname })).status, 200);
  const firstUser = user; user = { email: 'other@test.invalid', name: 'Other' };
  assert.equal((await (await check(req(generated.nickname))).json()).available, false);
  user = firstUser; assert.equal((await save({ nickname: '' })).status, 200); assert.equal((await (await check(req(generated.nickname))).json()).available, true);
  user = null; assert.equal((await check(req('Free'))).status, 401);
  await pool.end(); console.log('PASS unique nicknames: own nickname, case/space collisions, optional empty values, live availability, generated suggestion, save, conflict race rollback, release and authentication.');
})().catch(error => { console.error(error); process.exitCode = 1; });
