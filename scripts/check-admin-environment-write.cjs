const assert = require('node:assert/strict'), fs = require('node:fs/promises'), path = require('node:path');
const { load, root } = require('./lib/load-typescript.cjs');
const { readEnvironmentFile, writeEnvironmentFile, updateEnvironmentSource } = load(path.join(root, 'lib/admin-environment-file.ts'));
const { validateEnvironmentChanges } = load(path.join(root, 'lib/admin-environment.ts'));
(async () => {
  const base = path.join(root, '.tools', 'environment-tests'); await fs.mkdir(base, { recursive: true });
  const directory = await fs.mkdtemp(path.join(base, 'run-')), file = path.join(directory, '.env');
  const original = '# Keep this comment\r\nRESEND_API_KEY=old-key\r\nUNKNOWN="keep # this"\r\nMULTILINE="line one\nline two"\r\nAXLY_MAIL_ENABLED=false\r\nAXLY_MAIL_ENABLED=false\r\n';
  try {
    await fs.writeFile(file, original);
    const initial = await readEnvironmentFile(file, { NODE_ENV: 'production', RESEND_API_KEY: 'old-key', AXLY_MAIL_ENABLED: 'false' });
    assert.equal(initial.variables.find(v => v.name === 'NODE_ENV').value, 'production');
    const secret = 'replacement-$literal#value';
    const result = await writeEnvironmentFile({ RESEND_API_KEY: secret, AXLY_MAIL_ENABLED: 'true' }, initial.revision, file);
    assert.equal(result.saved, true); assert.equal(result.restartRequired, true);
    const saved = await fs.readFile(file, 'utf8');
    const oldApiKey = process.env.RESEND_API_KEY;
    delete process.env.RESEND_API_KEY;
    require('@next/env').loadEnvConfig(directory, false, { info() {}, error() {} }, true);
    assert.equal(process.env.RESEND_API_KEY, secret, 'Next.js loads the exact literal secret, including dollar signs');
    if (oldApiKey === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = oldApiKey;
    assert(saved.includes('# Keep this comment')); assert(saved.includes('UNKNOWN="keep # this"')); assert(saved.includes('MULTILINE="line one\nline two"'));
    assert.equal((saved.match(/^AXLY_MAIL_ENABLED=/gm) || []).length, 1, 'duplicate assignments consolidated');
    const next = await readEnvironmentFile(file, { RESEND_API_KEY: 'old-key', AXLY_MAIL_ENABLED: 'false' });
    assert.equal(next.variables.find(v => v.name === 'AXLY_MAIL_ENABLED').value, 'true');
    assert.equal(next.variables.find(v => v.name === 'AXLY_MAIL_ENABLED').pendingRestart, true);
    assert(!JSON.stringify(next).includes(secret));
    const backups = await fs.readdir(path.join(directory, '.data/environment-backups'));
    assert.equal(backups.length, 1); assert.equal(await fs.readFile(path.join(directory, '.data/environment-backups', backups[0]), 'utf8'), original);
    await assert.rejects(writeEnvironmentFile({ AXLY_MAIL_ENABLED: 'false' }, initial.revision, file), e => e.code === 'conflict');
    assert.equal(await fs.readFile(file, 'utf8'), saved, 'stale update does not change file');
    for (const changes of [{ NODE_ENV: 'test' }, { AXLY_MAIL_ENCRYPTION_KEY: 'new' }, { NODE_OPTIONS: '--require=bad' }, { PATH: '/bad' }, { AXLY_TEST_RUN: '1' }, { 'BAD-NAME': 'x' }, { lowercase: 'x' }, { NEXT_PUBLIC_APP_URL: 'javascript:alert(1)' }, { DATABASE_URL: 'bad' }, { RESEND_API_KEY: 'key\nEVIL=value' }, { AXLY_MAIL_ENABLED: 'yes' }]) {
      assert.throws(() => validateEnvironmentChanges(changes));
    }
    const concurrent = await Promise.allSettled([writeEnvironmentFile({ AXLY_MAIL_ENABLED: 'false' }, next.revision, file), writeEnvironmentFile({ AXLY_MAIL_PROVIDER: 'resend' }, next.revision, file)]);
    assert.equal(concurrent.filter(r => r.status === 'fulfilled').length, 1, 'only one concurrent writer succeeds');
    const beforeCreate = await readEnvironmentFile(file, {});
    const customSecret = 'custom-$literal#token';
    await writeEnvironmentFile({ AXLY_CUSTOM_TOKEN: customSecret }, beforeCreate.revision, file, true);
    const created = await readEnvironmentFile(file, {});
    const row = created.variables.find(row => row.name === 'AXLY_CUSTOM_TOKEN');
    assert.equal(row.group, 'custom'); assert.equal(row.present, true); assert.equal(row.editable, true);
    assert.equal(row.value, null); assert.equal(row.configured, true); assert.equal(row.pendingRestart, true);
    assert(!JSON.stringify(created).includes(customSecret), 'custom values never reach the browser');
    const contentAfterCreate = await fs.readFile(file, 'utf8');
    assert(contentAfterCreate.includes('AXLY_CUSTOM_TOKEN='));
    await assert.rejects(writeEnvironmentFile({ AXLY_CUSTOM_TOKEN: 'overwrite' }, created.revision, file, true), error => error.code === 'exists');
    assert.equal(await fs.readFile(file, 'utf8'), contentAfterCreate, 'create does not overwrite an existing variable');
    await assert.rejects(writeEnvironmentFile({ FIRST: '1', SECOND: '2' }, created.revision, file, true), error => error.code === 'invalid');
    await writeEnvironmentFile({ AXLY_EMPTY_SETTING: '' }, created.revision, file, true);
    const empty = await readEnvironmentFile(file, {});
    assert.equal(empty.variables.find(row => row.name === 'AXLY_EMPTY_SETTING').present, true);
    assert.equal(empty.variables.find(row => row.name === 'AXLY_EMPTY_SETTING').pendingRestart, true);
    const withComments=updateEnvironmentSource('AXLY_MAIL_FROM="Axly <mail@example.com>" # old comment\nOTHER=unchanged', { AXLY_MAIL_FROM: "Axly's team <mail@example.com>" });
    assert(withComments.includes('OTHER=unchanged'));assert(withComments.includes('# old comment'));
    console.log('PASS environment editing: backups, preserved comments/unknown keys/multiline content, dollar escaping, duplicate assignments, validation, conflict/concurrent writes and secret-free responses. Real .env untouched.');
  } finally {
    if (!path.resolve(directory).startsWith(path.resolve(base) + path.sep)) throw Error('Unsafe cleanup path');
    await fs.rm(directory, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
