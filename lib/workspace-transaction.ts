import { activeWorkspace } from '@/lib/workspace-context';
import { workspaceRuntimePool } from '@/lib/workspace-pools';
import { SqlitePool } from '@/lib/sqlite-pool';
import { databaseProvider } from '@/lib/database-config';
import type { IdentityQuery, IdentityResult } from '@/lib/identity-transaction';
export async function workspaceTransaction<T>(operation: Generator<IdentityQuery, T, IdentityResult>): Promise<T> {
  const context = activeWorkspace();
  if (!context) throw new Error('Workspace transaction requires an authenticated scope');
  const empty: IdentityResult = { rows: [], rowCount: 0 };
  if (databaseProvider === 'sqlite') {
    const pool = context.pool as unknown as SqlitePool;
    pool.database.exec('BEGIN IMMEDIATE');
    try {
      let step = operation.next(empty);
      while (!step.done) step = operation.next(pool.querySync(step.value.sql, step.value.params) as IdentityResult);
      pool.database.exec('COMMIT'); return step.value;
    } catch (error) { pool.database.exec('ROLLBACK'); throw error; }
  }
  const client = await workspaceRuntimePool().connect();
  try {
    await client.query('BEGIN');
    await client.query(`SET LOCAL search_path="workspace_${context.id.replaceAll('-', '')}"`);
    for (const [key, value] of Object.entries({ 'axly.organization_id': context.id, 'axly.user_id': context.userId, 'axly.user_email': context.email, 'axly.team_ids': JSON.stringify(context.teamIds), 'axly.role': context.role })) await client.query('SELECT set_config($1,$2,true)', [key, value]);
    let step = operation.next(empty);
    while (!step.done) step = operation.next(await client.query(step.value.sql, step.value.params));
    await client.query('COMMIT'); return step.value;
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
