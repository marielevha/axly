import { translate } from '@/lib/translations';
import { randomUUID } from 'node:crypto';
import { getIdentityPool as getDatabasePool } from '@/lib/db';
import { databaseProvider } from '@/lib/database-config';
import { SqlitePool } from '@/lib/sqlite-pool';
import { ensureInternalAuth } from '@/lib/auth/internal';
import type { AccountRole } from '@/lib/account-types';

export class AccountError extends Error {
  constructor(message: string, readonly status = 400, readonly messageKey?: import('@/lib/translations').MessageKey) { super(message); }
}
type Query = { sql: string; params?: unknown[] };
type Result = { rows: Record<string, unknown>[]; rowCount: number | null };
export type AccountMutation = {
  id: string; action: 'create' | 'update' | 'suspend' | 'activate' | 'reset-password' | 'revoke-sessions';
  name?: string; email?: string; role?: AccountRole; hash?: string;
};

/** One transaction includes current administrator checks, the change, revocation and audit. */
function* operation(actorId: string, mutation: AccountMutation): Generator<Query, void, Result> {
  const actor = (yield { sql: `SELECT u.email,u.role,COALESCE(s.status,'active') AS status FROM internal_users u LEFT JOIN internal_user_state s ON s.user_id=u.id WHERE u.id=$1`, params: [actorId] }).rows[0];
  if (!actor || actor.role !== 'Administrateur' || actor.status !== 'active') throw new AccountError(translate('fr', 'server.messages.administrator.access.required'), 403, "server.messages.administrator.access.required");
  const now = new Date().toISOString();
  let email = mutation.email;
  let detail = '';
  if (mutation.action === 'create') {
    yield { sql: 'INSERT INTO internal_users (id,email,name,password_hash,role,created_at) VALUES ($1,$2,$3,$4,$5,$6)', params: [mutation.id, mutation.email, mutation.name, mutation.hash, mutation.role, now] };
    detail = mutation.role!;
  } else {
    const target = (yield { sql: `SELECT u.id,u.email,u.role,u.name,COALESCE(s.status,'active') AS status FROM internal_users u LEFT JOIN internal_user_state s ON s.user_id=u.id WHERE u.id=$1`, params: [mutation.id] }).rows[0];
    if (!target) throw new AccountError(translate('fr', 'server.messages.account.not.found'), 404, "server.messages.account.not.found");
    email = String(target.email);
    const removesAdmin = target.role === 'Administrateur' && target.status === 'active' && (mutation.action === 'suspend' || (mutation.action === 'update' && mutation.role !== target.role));
    if (mutation.id === actorId && (mutation.action === 'suspend' || (mutation.action === 'update' && mutation.role !== target.role))) throw new AccountError(translate('fr', 'server.messages.you.cannot.suspend.your.account.or.change.your.own.role'), 400, "server.messages.you.cannot.suspend.your.account.or.change.your.own.role");
    if (removesAdmin) {
      const count = (yield { sql: `SELECT count(*) AS n FROM internal_users u LEFT JOIN internal_user_state s ON s.user_id=u.id WHERE u.role='Administrateur' AND COALESCE(s.status,'active')='active'` }).rows[0];
      if (Number(count.n) <= 1) throw new AccountError(translate('fr', 'server.messages.at.least.one.active.administrator.must.be.retained'), 400, "server.messages.at.least.one.active.administrator.must.be.retained");
    }
    if (mutation.action === 'update') {
      yield { sql: 'UPDATE internal_users SET name=$1,role=$2 WHERE id=$3', params: [mutation.name ?? target.name, mutation.role, mutation.id] };
      if (mutation.name) yield { sql: 'UPDATE profiles SET name=$1 WHERE email=$2', params: [mutation.name, email] };
      detail = `${target.role} → ${mutation.role}`;
    } else if (mutation.action === 'suspend' || mutation.action === 'activate') {
      yield { sql: 'INSERT INTO internal_user_state (user_id,status) VALUES ($1,$2) ON CONFLICT(user_id) DO UPDATE SET status=excluded.status', params: [mutation.id, mutation.action === 'suspend' ? 'suspended' : 'active'] };
    } else if (mutation.action === 'reset-password') {
      yield { sql: 'UPDATE internal_users SET password_hash=$1 WHERE id=$2', params: [mutation.hash, mutation.id] };
      yield { sql: 'DELETE FROM internal_login_attempts WHERE email=$1', params: [email] };
    }
    if (['suspend', 'reset-password', 'revoke-sessions'].includes(mutation.action) || (mutation.action === 'update' && mutation.role !== target.role)) {
      yield { sql: 'DELETE FROM internal_sessions WHERE user_id=$1', params: [mutation.id] };
    }
  }
  yield { sql: 'INSERT INTO internal_account_events (id,actor_email,target_email,action,detail,created_at) VALUES ($1,$2,$3,$4,$5,$6)', params: [randomUUID(), actor.email, email, mutation.action, detail, now] };
}

export async function mutateAccount(actorId: string, mutation: AccountMutation): Promise<void> {
  await ensureInternalAuth();
  const pool = getDatabasePool();
  const steps = operation(actorId, mutation);
  const empty: Result = { rows: [], rowCount: 0 };
  if (databaseProvider === 'sqlite') {
    const sqlite = pool as unknown as SqlitePool;
    // No await inside this block: other requests cannot interleave on this connection.
    sqlite.database.exec('BEGIN IMMEDIATE');
    try {
      let step = steps.next(empty);
      while (!step.done) {
        const result = sqlite.querySync(step.value.sql, step.value.params) as Result;
        step = steps.next(result);
      }
      sqlite.database.exec('COMMIT');
    } catch (error) { sqlite.database.exec('ROLLBACK'); throw error; }
    return;
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('LOCK TABLE internal_users IN EXCLUSIVE MODE');
    let step = steps.next(empty);
    while (!step.done) { const result = await client.query(step.value.sql, step.value.params); step = steps.next(result); }
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
