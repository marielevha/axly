const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawnSync } = require('node:child_process');
const { init, metadata, event, finalize } = require('./deploy-log.cjs');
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
  console.log('PASS deployment logs: new/existing directory, isolated runs, timestamps, output capture, secret filtering, step logs, events and final summaries.');
} finally { fs.rmSync(temp, { recursive: true, force: true }); }
