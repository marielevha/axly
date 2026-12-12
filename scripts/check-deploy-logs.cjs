const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawnSync } = require('node:child_process');
const { init, retarget, prune, metadata, event, finalize } = require('./deploy-log.cjs');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'axly-log-tests-'));
try {
  const root = path.join(temp, 'logs'), env = path.join(temp, '.env');
  const secret = 'test-private-api-key-1234', custom = 'custom-private-value-5678', password = 'private-db-password';
  const url = `postgresql://fixture:${password}@localhost:5432/test`;
  fs.writeFileSync(env, `RESEND_API_KEY=${secret}\nCUSTOM_SETTING=${custom}\nDATABASE_URL=${url}\nNEXT_PUBLIC_APP_URL=https://example.test\n`);
  const run = init(root, '/opt/axly/app', 'main');
  assert.equal(JSON.parse(fs.readFileSync(path.join(run, 'summary.json'))).logDirectoryCreated, true);
  fs.writeFileSync(path.join(root, 'existing-marker'), 'keep');
  const mode = fs.statSync(root).mode;
  const second = init(root, '/opt/axly/app', 'main');
  assert.notEqual(second, run); assert.equal(fs.statSync(root).mode, mode);
  assert.equal(fs.readFileSync(path.join(root, 'existing-marker'), 'utf8'), 'keep');
  assert.equal(JSON.parse(fs.readFileSync(path.join(second, 'summary.json'))).logDirectoryCreated, false);
  const input = `first line\n\x1b[31m${secret}\x1b[0m\n${custom}\n${url}\n${password}\nPASSWORD=unknown-password-value\nlast line without newline`;
  const file = path.join(run, 'deployment.log');
  const result = spawnSync(process.execPath, [path.join(__dirname, 'deploy-log.cjs'), 'stream', file, env], { input, encoding: 'utf8' });
  assert.equal(result.status, 0);
  const content = fs.readFileSync(file, 'utf8');
  for (const value of [secret, custom, url, password, 'unknown-password-value']) {
    assert(!content.includes(value)); assert(!result.stdout.includes(value));
  }
  assert(content.includes('[REDACTED]')); assert(!content.includes('\x1b'));
  assert(content.includes('last line without newline')); assert(/^\[\d{4}-\d\d-\d\dT/.test(content));
  const stepFile = path.join(run, 'steps', '01-build.log');
  const step = spawnSync(process.execPath, [path.join(__dirname, 'deploy-log.cjs'), 'stream', stepFile, env, 'plain'], { input: 'build details\n', encoding: 'utf8' });
  assert.equal(step.stdout, 'build details\n'); assert(fs.readFileSync(stepFile, 'utf8').includes('build details'));
  metadata(run, env, ['previousCommit', 'abc123', 'diagnostic', url]);
  event(run, env, 'step-end', 'build', 'failed', 23, 5);
  finalize(run, env, 23, 'rolled_back', 'recovery-health');
  const summary = JSON.parse(fs.readFileSync(path.join(run, 'summary.json')));
  assert.equal(summary.exitCode, 23); assert.equal(summary.status, 'rolled_back'); assert.equal(summary.previousCommit, 'abc123');
  assert(summary.finishedAt); assert(summary.durationSeconds >= 0); assert(!JSON.stringify(summary).includes(password));
  const events = fs.readFileSync(path.join(run, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(events[0].event, 'step-end'); assert.equal(events[0].durationSeconds, 5);
  assert.equal(events[1].event, 'deployment-finished'); assert.equal(events[1].exitCode, 23);
  fs.writeFileSync(path.join(temp, 'not-a-directory'), 'file');
  assert.throws(() => init(path.join(temp, 'not-a-directory'), '/app', 'main'));
  if (process.getuid) {
    assert.equal(fs.statSync(run).mode & 0o777, 0o700);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  }
  // Run names carry the commit: current HEAD at start, then the deployed commit.
  assert.match(path.basename(run), /^deploy-\d{8}T\d{6}Z-unknown-[0-9a-f]{8}$/);
  const named = init(root, '/opt/axly/app', 'main', '19973fbd2c1e0000000000000000000000000000');
  assert.match(path.basename(named), /^deploy-\d{8}T\d{6}Z-19973fb-[0-9a-f]{8}$/);
  const moved = retarget(named, '6f04c03b4ea7769fa5bba5f07e7728917fd6cfbc');
  assert.match(path.basename(moved), /^deploy-\d{8}T\d{6}Z-6f04c03-[0-9a-f]{8}$/);
  assert(!fs.existsSync(named)); assert.equal(path.basename(named).slice(-8), path.basename(moved).slice(-8));
  const movedSummary = JSON.parse(fs.readFileSync(path.join(moved, 'summary.json')));
  assert.equal(movedSummary.id, path.basename(moved)); assert.equal(movedSummary.startCommit, '19973fbd2c1e0000000000000000000000000000');
  assert.equal(retarget(moved, '6f04c03b4ea7769fa5bba5f07e7728917fd6cfbc'), moved);
  assert.throws(() => retarget(path.join(root, 'existing-marker'), 'abcdef1'));
  // Retention: newest runs kept, current and backup-referenced runs protected, other entries untouched.
  const retention = path.join(temp, 'retention'), backups = path.join(temp, 'backups');
  fs.mkdirSync(retention); fs.mkdirSync(path.join(backups, 'release-old'), { recursive: true });
  const names = ['deploy-20261201T100000Z-aaaaaaa-00000001', 'deploy-20261202T100000Z-00000002', 'deploy-20261203T100000Z-bbbbbbb-00000003', 'deploy-20261204T100000Z-ccccccc-00000004', 'deploy-20261205T100000Z-ddddddd-00000005'];
  for (const name of names) fs.mkdirSync(path.join(retention, name));
  fs.mkdirSync(path.join(retention, 'unrelated-folder'));
  fs.writeFileSync(path.join(backups, 'release-old', 'logs.path'), path.join(retention, names[1]) + '\n');
  const removed = prune(retention, 2, path.join(retention, names[0]), backups);
  assert.deepEqual(removed.sort(), [names[2]]);
  for (const name of [names[0], names[1], names[3], names[4], 'unrelated-folder']) assert(fs.existsSync(path.join(retention, name)), name);
  assert.throws(() => prune(retention, 0, names[0], backups));
  console.log('PASS deployment logs: new/existing directory, isolated runs, commit-named runs, retention, timestamps, output capture, secret filtering, step logs, events and final summaries.');
} finally { fs.rmSync(temp, { recursive: true, force: true }); }
