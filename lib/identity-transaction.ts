import { getIdentityPool } from '@/lib/db';
import { databaseProvider } from '@/lib/database-config';
import { SqlitePool } from '@/lib/sqlite-pool';
export interface IdentityQuery { sql: string; params?: unknown[] }
export interface IdentityResult { rows: Record<string, unknown>[]; rowCount: number | null }
export async function identityTransaction<T>(operation: Generator<IdentityQuery, T, IdentityResult>): Promise<T> {
  const pool = getIdentityPool();
  const empty: IdentityResult = { rows: [], rowCount: 0 };
  if (databaseProvider === 'sqlite') {
    const sqlite = pool as unknown as SqlitePool;
    sqlite.database.exec('BEGIN IMMEDIATE');
    try {
      let step = operation.next(empty);
      while (!step.done) step = operation.next(sqlite.querySync(step.value.sql, step.value.params) as IdentityResult);
      sqlite.database.exec('COMMIT');
      return step.value;
    } catch (error) { sqlite.database.exec('ROLLBACK'); throw error; }
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Serializes organization membership/seat/ownership changes across all server workers.
    await client.query("SELECT pg_advisory_xact_lock(719338201)");
    let step = operation.next(empty);
    while (!step.done) step = operation.next(await client.query(step.value.sql, step.value.params));
    await client.query('COMMIT');
    return step.value;
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
