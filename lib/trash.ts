import { pageSizeFor } from './pagination-config';
import { getIdentityPool, getDatabasePool } from '@/lib/db';
import { getSessionFromRequest } from '@/lib/auth/session';
import { getRole, roleAtLeast } from '@/lib/server-user';
import { activeWorkspace, inWorkspace } from '@/lib/workspace-context';
import { databaseProvider } from '@/lib/database-config';
import { toIso } from '@/lib/queries';

export class TrashError extends Error { constructor(public status: number) { super('Trash operation unavailable'); } }
type Query = (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
async function transaction<T>(run: (query: Query) => Promise<T>): Promise<T> {
  const context = activeWorkspace();
  if (databaseProvider === 'sqlite') {
    const pool = getDatabasePool();
    const execute = () => run((sql, params) => pool.query(sql, params));
    return context ? inWorkspace({ ...context, trashMode: true }, execute) : execute();
  }
  const client = await getIdentityPool().connect();
  try {
    await client.query('BEGIN');
    const namespace = context ? `workspace_${context.id.replaceAll('-', '')}` : 'public';
    await client.query(`SET LOCAL search_path="${namespace}",pg_catalog`);
    const settings = { 'axly.trash_mode': '1', ...(context ? { 'axly.organization_id': context.id, 'axly.user_id': context.userId, 'axly.user_email': context.email, 'axly.team_ids': JSON.stringify(context.teamIds), 'axly.role': context.role } : {}) };
    for (const [key, value] of Object.entries(settings)) await client.query('SELECT set_config($1,$2,true)', [key, value]);
    const result = await run((sql, params) => client.query(sql, params));
    await client.query('COMMIT'); return result;
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
async function actor(req: Request) {
  const user = await getSessionFromRequest(req);
  if (!user) throw new TrashError(401);
  return { ...user, moderate: roleAtLeast(await getRole(req), 'Modérateur') };
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Taxonomy deletion must also consider references retained in trash. Counts reveal no content. */
export async function countPromptReferences(req: Request, column: 'category_id' | 'ai_model' | 'challenge_id', value: string) {
  const user = await actor(req);
  if (!user.moderate) throw new TrashError(403);
  return transaction(async query => Number((await query(`SELECT count(*)::int AS n FROM prompts WHERE ${column}=$1`, [value])).rows[0]?.n ?? 0));
}
/** Moderation may detach rejected taxonomy metadata without deleting retained content. */
export async function detachPromptReference(req: Request, column: 'category_id' | 'ai_model', oldValue: string, replacement: string | null) {
  const user = await actor(req);
  if (!user.moderate) throw new TrashError(403);
  await transaction(query => query(`UPDATE prompts SET ${column}=$2 WHERE ${column}=$1`, [oldValue, replacement]));
}
export async function moveToTrash(req: Request, id: string, kind: 'prompt' | 'collection') {
  if (!uuid.test(id)) throw new TrashError(404);
  const user = await actor(req), table = kind === 'prompt' ? 'prompts' : 'collections';
  const permitted = kind === 'prompt' ? "(author_email=$4 OR ($5::boolean AND status='published' AND visibility='team'))" : 'owner_email=$4';
  return transaction(async query => {
    const result = await query(`UPDATE ${table} SET deleted_at=$2,deleted_by=$3 WHERE id=$1 AND deleted_at IS NULL AND ${permitted} RETURNING id`, kind === 'prompt' ? [id, new Date().toISOString(), user.sub, user.email, user.moderate] : [id, new Date().toISOString(), user.sub, user.email]);
    if (!result.rows.length) throw new TrashError(404);
    return { ok: true, trashed: true };
  });
}
export async function listTrash(req: Request) {
  const pageSize = pageSizeFor('trash');
  const user = await actor(req), page = Number(new URL(req.url).searchParams.get('page') ?? 0);
  if (!Number.isInteger(page) || page < 0 || page > 10000) throw new TrashError(400);
  return transaction(async query => {
    const rows = await query(`SELECT id,title AS name,'prompt' AS kind,deleted_at FROM prompts WHERE deleted_at IS NOT NULL AND (author_email=$1 OR ($2::boolean AND status='published' AND visibility='team'))
      UNION ALL SELECT id,name,'collection' AS kind,deleted_at FROM collections WHERE deleted_at IS NOT NULL AND owner_email=$1
      ORDER BY deleted_at DESC,id LIMIT ${pageSize + 1} OFFSET $3`, [user.email, user.moderate, page * pageSize]);
    return { items: rows.rows.slice(0, pageSize).map(row => ({ id: row.id, name: row.name, kind: row.kind, deletedAt: toIso(row.deleted_at) })), hasMore: rows.rows.length > pageSize };
  });
}
export async function restoreTrash(req: Request, id: string, kind: 'prompt' | 'collection') {
  if (!uuid.test(id)) throw new TrashError(404);
  const user = await actor(req), table = kind === 'prompt' ? 'prompts' : 'collections';
  const permitted = kind === 'prompt' ? "(author_email=$2 OR ($3::boolean AND status='published' AND visibility='team'))" : 'owner_email=$2';
  return transaction(async query => {
    if (kind === 'prompt' && activeWorkspace() && databaseProvider === 'postgres') {
      // Lock and authorize the OLD public/owned row before allowing its draft RETURNING.
      const old = await query(`SELECT id FROM prompts WHERE id=$1 AND deleted_at IS NOT NULL AND ${permitted} FOR UPDATE`, [id, user.email, user.moderate]);
      if (!old.rows.length) throw new TrashError(404);
      await query("SELECT set_config('axly.restore_prompt_id',$1,true)", [id]);
    }
    const result = await query(`UPDATE ${table} SET deleted_at=NULL,deleted_by=NULL${kind === 'prompt' ? ",status='draft'" : ''} WHERE id=$1 AND deleted_at IS NOT NULL AND ${permitted} RETURNING id`, kind === 'prompt' ? [id, user.email, user.moderate] : [id, user.email]);
    if (!result.rows.length) throw new TrashError(404);
    return { ok: true, restored: true, ...(kind === 'prompt' ? { status: 'draft' } : {}) };
  });
}
