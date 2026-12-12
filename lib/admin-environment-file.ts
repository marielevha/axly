import { promises as fs, constants } from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { parseEnv } from 'node:util';
import { environmentSummary, EnvironmentError, validateEnvironmentChanges } from '@/lib/admin-environment';

const revision = (source: string) => createHash('sha256').update(source).digest('hex');
function parse(source: string): Record<string, string | undefined> {
  return Object.fromEntries(Object.entries(parseEnv(source)).map(([key, value]) => [key, value?.replace(/\\\$/g, '$')]));
}
export function environmentFilePath() {
  // Integration tests must never edit the application's real .env.
  if (process.env.AXLY_TEST_RUN === '1' && /^axly_test_[a-f0-9]{24}$/.test(process.env.AXLY_TEST_DATABASE ?? '')) {
    const candidate = path.resolve(process.env.AXLY_TEST_ENV_FILE ?? '');
    const directory = path.resolve(process.cwd(), '.tools', 'postgres-tests') + path.sep;
    if (candidate.startsWith(directory) && candidate.endsWith('.env')) return candidate;
    throw new EnvironmentError('unavailable', 503);
  }
  return path.join(process.cwd(), '.env');
}
async function read(file: string) {
  const stat = await fs.lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 131072) throw new EnvironmentError('unavailable', 503);
  return fs.readFile(file, 'utf8');
}
export async function readEnvironmentFile(file = environmentFilePath(), runtime = process.env) {
  const source = await read(file), saved = parse(source);
  let writable = true;
  try { await fs.access(file, constants.W_OK); await fs.access(path.dirname(file), constants.W_OK); }
  catch { writable = false; }
  const variables = environmentSummary({ ...saved, NODE_ENV: runtime.NODE_ENV }, Object.keys(saved)).map(row => ({ ...row, present: Object.hasOwn(saved, row.name), pendingRestart: row.name !== 'NODE_ENV' && ((saved[row.name] ?? '') !== (runtime[row.name] ?? '') || (Object.hasOwn(saved, row.name) && runtime[row.name] === undefined)) }));
  return { variables, revision: revision(source), writable, restartRequired: variables.some(row => row.pendingRestart) };
}

/** Preserve comments and unrelated assignments; fail closed if parsing changes other keys. */
export function updateEnvironmentSource(source: string, input: unknown) {
  const changes = validateEnvironmentChanges(input), previous = parse(source);
  const found = new Set<string>();
  const encode = (key: string) => {
    const value = changes[key].replace(/\$/g, '\\$');
    const quote = value.includes("'") ? '"' : "'";
    return `${key}=${quote}${value}${quote}`;
  };
  const pattern = /^[ \t]*(?:export[ \t]+)?([A-Za-z_][A-Za-z0-9_]*)[ \t]*=[ \t]*(?:"(?:\\.|[^"\\])*"|'[^']*'|`[^`]*`|[^#\r\n]*)([ \t]*#[^\r\n]*)?/gm;
  let next = source.replace(pattern, (line, key: string, comment: string | undefined) => {
    if (!Object.hasOwn(changes, key)) return line;
    if (found.has(key)) return comment?.trimStart() ?? '';
    found.add(key); return encode(key) + (comment ? ' ' + comment.trimStart() : '');
  });
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  for (const key of Object.keys(changes)) if (!found.has(key)) next += `${next.endsWith('\n') ? '' : newline}${encode(key)}${newline}`;
  const parsed = parse(next);
  for (const [key, value] of Object.entries(changes)) if (parsed[key] !== value) throw new EnvironmentError('invalid');
  for (const [key, value] of Object.entries(previous)) if (!Object.hasOwn(changes, key) && parsed[key] !== value) throw new EnvironmentError('invalid');
  return next;
}

export async function writeEnvironmentFile(input: unknown, expectedRevision: string, file = environmentFilePath(), createOnly = false) {
  const changes = validateEnvironmentChanges(input);
  if (createOnly && Object.keys(changes).length !== 1) throw new EnvironmentError('invalid');
  const lockPath = `${file}.lock`;
  let lock;
  try { lock = await fs.open(lockPath, 'wx', 0o600); }
  catch (error) { throw new EnvironmentError((error as NodeJS.ErrnoException).code === 'EEXIST' ? 'conflict' : 'readonly', 409); }
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    const source = await read(file);
    if (revision(source) !== expectedRevision) throw new EnvironmentError('conflict', 409);
    if (createOnly && Object.hasOwn(parse(source), Object.keys(changes)[0])) throw new EnvironmentError('exists', 409);
    await fs.access(file, constants.W_OK);
    const next = updateEnvironmentSource(source, changes);
    if (Buffer.byteLength(next, 'utf8') > 131072) throw new EnvironmentError('invalid');
    const backupDir = path.join(path.dirname(file), '.data', 'environment-backups');
    await fs.mkdir(backupDir, { recursive: true, mode: 0o700 });
    await fs.chmod(backupDir, 0o700);
    const backup = path.join(backupDir, `${Date.now()}-${randomUUID()}.env`);
    await fs.writeFile(backup, source, { mode: 0o600, flag: 'wx' });
    const handle = await fs.open(temp, 'wx', 0o600);
    try { await handle.writeFile(next); await handle.sync(); } finally { await handle.close(); }
    // Recheck immediately before replacing to detect external edits during preparation.
    if (revision(await read(file)) !== expectedRevision) throw new EnvironmentError('conflict', 409);
    await fs.rename(temp, file);
    return { saved: true, restartRequired: true, changed: Object.keys(changes), revision: revision(next) };
  } catch (error) {
    if (error instanceof EnvironmentError) throw error;
    throw new EnvironmentError('readonly', 503);
  } finally {
    await fs.unlink(temp).catch(() => {});
    await lock.close();
    await fs.unlink(lockPath).catch(() => {});
  }
}
