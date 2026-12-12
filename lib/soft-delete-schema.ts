import type { DatabaseSync } from 'node:sqlite';
/** Only an already-authorized restoration can expose its resulting draft to RETURNING. */
export const restorePromptScope = `id::text=current_setting('axly.restore_prompt_id',true)
 AND current_setting('axly.trash_mode',true)='1'
 AND current_setting('axly.role',true) IN ('owner','admin','manager')
 AND organization_id=current_setting('axly.organization_id',true)
 AND EXISTS (SELECT 1 FROM public.organization_memberships m JOIN public.organizations o ON o.id=m.organization_id
 LEFT JOIN public.internal_user_state s ON s.user_id=m.user_id
 WHERE m.organization_id=current_setting('axly.organization_id',true) AND m.user_id=current_setting('axly.user_id',true)
 AND m.role=current_setting('axly.role',true) AND m.status='active' AND o.status='active' AND COALESCE(s.status,'active')='active')`;
export function installSqliteSoftDelete(database: DatabaseSync) {
  const activityColumns = database.prepare('PRAGMA main.table_info(activities)').all();
  if (activityColumns.length && !activityColumns.some(c => c.name === 'collection_id')) {
    database.exec('ALTER TABLE main.activities ADD COLUMN collection_id TEXT');
    database.exec(`UPDATE main.activities SET collection_id=(SELECT min(c.id) FROM main.collections c WHERE c.owner_email=activities.actor_email AND c.name=activities.prompt_title HAVING count(*)=1) WHERE type='collection'`);
  }
  for (const table of ['prompts', 'collections']) {
    const columns = database.prepare(`PRAGMA main.table_info(${table})`).all();
    if (!columns.length) continue;
    if (!columns.some(c => c.name === 'deleted_at')) database.exec(`ALTER TABLE main.${table} ADD COLUMN deleted_at TEXT`);
    if (!columns.some(c => c.name === 'deleted_by')) database.exec(`ALTER TABLE main.${table} ADD COLUMN deleted_by TEXT`);
    for (const operation of ['INSERT', 'UPDATE']) database.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_trash_pair_${operation.toLowerCase()} BEFORE ${operation} ON main.${table}
      WHEN (NEW.deleted_at IS NULL) <> (NEW.deleted_by IS NULL)
      BEGIN SELECT RAISE(ABORT,'Inconsistent trash metadata'); END;`);
  }
}
