import { randomBytes, randomUUID, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { getIdentityPool as getDatabasePool } from '@/lib/db';
import { databaseProvider } from '@/lib/database-config';
import { sessionPolicy } from './session-policy';
const derive = (password: string, salt: string): Promise<Buffer> => new Promise((resolve, reject) => {
  scrypt(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (error, key) => error ? reject(error) : resolve(key));
});
export const tokenHash = (token: string): string => createHash('sha256').update(token).digest('hex');
let ready: Promise<void> | undefined;
export function ensureInternalAuth(): Promise<void> {
  ready ??= getDatabasePool().query(`
    CREATE TABLE IF NOT EXISTS internal_users (id text PRIMARY KEY, email text UNIQUE NOT NULL, name text NOT NULL, password_hash text NOT NULL, role text NOT NULL, created_at text NOT NULL,updated_at timestamptz DEFAULT now());
    CREATE TABLE IF NOT EXISTS internal_sessions (token_hash text PRIMARY KEY, user_id text NOT NULL REFERENCES internal_users(id) ON DELETE CASCADE, expires_at text NOT NULL);
    ALTER TABLE internal_sessions ADD COLUMN IF NOT EXISTS last_activity_at text;
    ALTER TABLE internal_sessions ADD COLUMN IF NOT EXISTS remembered integer NOT NULL DEFAULT 0;
    CREATE TABLE IF NOT EXISTS internal_login_attempts (email text PRIMARY KEY, attempts integer NOT NULL, reset_at text NOT NULL);
    CREATE TABLE IF NOT EXISTS internal_user_state (user_id text PRIMARY KEY REFERENCES internal_users(id) ON DELETE CASCADE, status text NOT NULL DEFAULT 'active', last_login_at text,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
    CREATE TABLE IF NOT EXISTS internal_account_events (id text PRIMARY KEY, actor_email text NOT NULL, target_email text NOT NULL, action text NOT NULL, detail text NOT NULL, created_at text NOT NULL);
    CREATE TABLE IF NOT EXISTS internal_user_security (user_id text PRIMARY KEY REFERENCES internal_users(id) ON DELETE CASCADE,email_verified_at text,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
    CREATE TABLE IF NOT EXISTS internal_auth_tokens (token_hash text PRIMARY KEY,user_id text NOT NULL REFERENCES internal_users(id) ON DELETE CASCADE,purpose text NOT NULL CHECK(purpose IN ('reset','verify')),email text NOT NULL,credential_hash text NOT NULL,expires_at text NOT NULL,created_at text NOT NULL,used_at text);
    CREATE INDEX IF NOT EXISTS internal_auth_tokens_user_idx ON internal_auth_tokens(user_id,purpose);
    CREATE TABLE IF NOT EXISTS internal_auth_limits (key_hash text PRIMARY KEY,attempts integer NOT NULL,window_end text NOT NULL);
  `).then(() => undefined).catch(e => { ready = undefined; throw e; });
  return ready;
}
export async function passwordHash(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const key = await derive(password, salt);
  return 'scrypt:' + salt + ':' + key.toString('hex');
}
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  const [, salt, hex] = hash.split(':');
  const key = await derive(password, salt);
  const expected = Buffer.from(hex, 'hex');
  return expected.length === key.length && timingSafeEqual(expected, key);
}
export async function createUser(email: string, name: string, password: string): Promise<void> {
  await ensureInternalAuth();
  const hash = await passwordHash(password);
  const pool = getDatabasePool();
  const client = databaseProvider === 'postgres' ? await pool.connect() : pool;
  try {
    if (databaseProvider === 'postgres') {
      await client.query('BEGIN');
      await client.query('LOCK TABLE internal_users IN EXCLUSIVE MODE');
    }
    await client.query(`INSERT INTO internal_users (id,email,name,password_hash,role,created_at)
      SELECT $1,$2,$3,$4,CASE WHEN EXISTS (SELECT 1 FROM internal_users) THEN 'Contributeur' ELSE 'Administrateur' END,$5`,
      [randomUUID(), email, name, hash, new Date().toISOString()]);
    if (databaseProvider === 'postgres') await client.query('COMMIT');
  } catch (e) {
    if (databaseProvider === 'postgres') await client.query('ROLLBACK');
    throw e;
  } finally {
    if ('release' in client) client.release();
  }
}
export async function authenticate(email: string, password: string) {
  await ensureInternalAuth();
  const pool = getDatabasePool();
  await pool.query('DELETE FROM internal_login_attempts WHERE reset_at < $1', [new Date().toISOString()]);
  await pool.query(`INSERT INTO internal_login_attempts (email,attempts,reset_at) VALUES ($1,1,$2)
    ON CONFLICT(email) DO UPDATE SET attempts=CASE WHEN internal_login_attempts.reset_at < $3 THEN 1 ELSE internal_login_attempts.attempts+1 END,
    reset_at=CASE WHEN internal_login_attempts.reset_at < $3 THEN $2 ELSE internal_login_attempts.reset_at END`,
    [email, new Date(Date.now() + 15 * 60 * 1000).toISOString(), new Date().toISOString()]);
  const attempt = await pool.query('SELECT attempts FROM internal_login_attempts WHERE email=$1', [email]);
  if (attempt.rows[0].attempts > 10) return null;
  const result = await pool.query("SELECT u.id,u.email,u.name,u.password_hash,COALESCE(s.status,'active') AS status FROM internal_users u LEFT JOIN internal_user_state s ON s.user_id=u.id WHERE u.email=$1", [email]);
  const user = result.rows[0];
  const dummy = 'scrypt:00000000000000000000000000000000:' + '00'.repeat(64);
  if (!(await verifyPassword(password, user?.password_hash ?? dummy)) || !user || user.status !== 'active') return null;
  await pool.query('DELETE FROM internal_login_attempts WHERE email=$1', [email]);
  await pool.query("INSERT INTO internal_user_state (user_id,status,last_login_at) VALUES ($1,'active',$2) ON CONFLICT(user_id) DO UPDATE SET last_login_at=excluded.last_login_at", [user.id, new Date().toISOString()]);
  return { sub: user.id as string, email: user.email as string, name: user.name as string };
}
export async function issueSession(userId: string, remember = false): Promise<string> {
  await ensureInternalAuth();
  const token = randomBytes(32).toString('base64url');
  const pool = getDatabasePool();
  await pool.query('DELETE FROM internal_sessions WHERE expires_at < $1', [new Date().toISOString()]);
  const now = Date.now();
  await pool.query('INSERT INTO internal_sessions (token_hash,user_id,expires_at,last_activity_at,remembered) VALUES ($1,$2,$3,$4,$5)', [tokenHash(token), userId, new Date(now + sessionPolicy().absolute * 1000).toISOString(), new Date(now).toISOString(), remember ? 1 : 0]);
  return token;
}

