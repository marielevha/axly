// Built-in modules only: available even when npm ci fails halfway through.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { randomBytes } = require('node:crypto');
const { parseEnv } = require('node:util');

function scrubber(envFile) {
  let saved = {};
  try { saved = parseEnv(fs.readFileSync(envFile, 'utf8')); } catch {}
  const values = new Set();
  const publicSettings = new Set(['NODE_ENV', 'NEXT_PUBLIC_APP_URL', 'AXLY_COMMUNITY_ONLY', 'AXLY_BIND_HOST', 'DB_PROVIDER', 'AXLY_MAIL_PROVIDER', 'AXLY_MAIL_ENABLED', 'AXLY_MAIL_FROM', 'AXLY_MAIL_REPLY_TO', 'STRIPE_BILLING_MODE', 'SUPPORT_MERCHANT_COUNTRY', 'SUPPORT_PAYPAL_MODE', 'SUPPORT_PAYPAL_ELIGIBILITY_CONFIRMED', 'SUPPORT_STRIPE_ELIGIBILITY_CONFIRMED']);
  for (const [key, value] of Object.entries({ ...process.env, ...saved })) {
    if ((/(?:SECRET|PASSWORD|TOKEN|KEY|CREDENTIAL|DATABASE_URL|CONNECTION_STRING)/i.test(key) && value?.length >= 4) || (Object.hasOwn(saved, key) && !publicSettings.has(key) && value?.length >= 8)) {
      values.add(value); value.split(/\r?\n/).filter(part => part.length >= 4).forEach(part => values.add(part));
      try { const password = decodeURIComponent(new URL(value).password); if (password.length >= 4) values.add(password); } catch {}
    }
  }
  const secrets = [...values].sort((a, b) => b.length - a.length);
  return value => {
    let text = String(value).replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '');
    for (const secret of secrets) text = text.split(secret).join('[REDACTED]');
    return text.replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+:[^\s/@]+@/gi, '$1[REDACTED]@')
      .replace(/\b([A-Z_]*(?:SECRET|PASSWORD|TOKEN|API_KEY|PRIVATE_KEY|DATABASE_URL)[A-Z_]*)\s*[=:]\s*[^\r\n]+/gi, '$1=[REDACTED]');
  };
}
function writeJson(file, value) {
  const temp = file + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(temp, file);
}
function init(root, appDir, branch) {
  if (!path.isAbsolute(root)) throw new Error('Absolute log directory required');
  let created = false;
  try { fs.lstatSync(root); } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    fs.mkdirSync(root, { recursive: true, mode: 0o750 }); fs.chmodSync(root, 0o750); created = true;
  }
  const stat = fs.lstatSync(root);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Unsafe log directory');
  if (process.getuid && (stat.uid !== 0 || (stat.mode & 0o022))) throw new Error('Existing log directory must be root owned and not writable by group/others');
  const id = 'deploy-' + new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z') + '-' + randomBytes(4).toString('hex');
  const run = path.join(root, id); fs.mkdirSync(run, { mode: 0o700 }); fs.mkdirSync(path.join(run, 'steps'), { mode: 0o700 });
  writeJson(path.join(run, 'summary.json'), { id, startedAt: new Date().toISOString(), status: 'running', host: os.hostname(), platform: process.platform, kernel: os.release(), architecture: process.arch, node: process.version, appDirectory: appDir, branch, logDirectoryCreated: created });
  return run;
}
function event(run, env, kind, stage, status, code, duration) {
  const clean = scrubber(env);
  fs.appendFileSync(path.join(run, 'events.jsonl'), JSON.stringify({ at: new Date().toISOString(), event: kind, stage: clean(stage), status, exitCode: Number(code), durationSeconds: Number(duration) }) + '\n', { mode: 0o600 });
}
function metadata(run, env, pairs) {
  const file = path.join(run, 'summary.json'), summary = JSON.parse(fs.readFileSync(file, 'utf8')), clean = scrubber(env);
  for (let i = 0; i < pairs.length; i += 2) summary[pairs[i]] = clean(pairs[i + 1]);
  writeJson(file, summary);
}
function finalize(run, env, code, status, stage) {
  const file = path.join(run, 'summary.json'), summary = JSON.parse(fs.readFileSync(file, 'utf8'));
  Object.assign(summary, { finishedAt: new Date().toISOString(), durationSeconds: Math.round((Date.now() - Date.parse(summary.startedAt)) / 1000), exitCode: Number(code), status, lastStage: scrubber(env)(stage) });
  writeJson(file, summary);
  event(run, env, 'deployment-finished', stage, status, code, summary.durationSeconds);
}
async function stream(file, env, plain = false) {
  const clean = scrubber(env), fd = fs.openSync(file, 'a', 0o600);
  const readline = require('node:readline').createInterface({ input: process.stdin, crlfDelay: Infinity });
  try {
    for await (const input of readline) {
      const line = clean(input), formatted = `[${new Date().toISOString()}] ${line}\n`;
      fs.writeSync(fd, formatted); process.stdout.write(plain ? line + '\n' : formatted);
    }
  } finally { fs.fsyncSync(fd); fs.closeSync(fd); }
}
module.exports = { init, scrubber, event, metadata, finalize, stream };
if (require.main === module) {
  const [mode, ...args] = process.argv.slice(2);
  (async () => {
    if (mode === 'init') console.log(init(...args));
    else if (mode === 'event') event(...args);
    else if (mode === 'metadata') metadata(args[0], args[1], args.slice(2));
    else if (mode === 'finish') finalize(...args);
    else if (mode === 'stream') await stream(args[0], args[1], args[2] === 'plain');
    else throw new Error('Unknown log operation');
  })().catch(() => { console.error('Deployment log operation failed. Check log directory permissions and free disk space.'); process.exitCode = 74; });
}
