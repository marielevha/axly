import type { DatabaseSync } from 'node:sqlite';

/** No timestamps on immutable event/version logs or short-lived security tokens. */
export const timestampEntities = [
  { name: 'profiles', mutable: true }, { name: 'internal_users', mutable: true },
  { name: 'internal_user_state', mutable: true }, { name: 'internal_user_security', mutable: true },
  { name: 'categories', mutable: true }, { name: 'ai_models', mutable: true },
  { name: 'prompts', mutable: true }, { name: 'reviews', mutable: true },
  { name: 'comments', mutable: true, updatedSources: ['edited_at', 'created_at'] },
  { name: 'collections', mutable: true }, { name: 'challenges', mutable: true },
  { name: 'notifications', mutable: true },
  { name: 'collection_prompts', mutable: false, createdSource: 'added_at' },
  { name: 'badges', mutable: false, createdSource: 'earned_at' },
  { name: 'badge_definitions', mutable: true }, { name: 'badge_designs', mutable: true },
  { name: 'badge_rule_sets', mutable: true }, { name: 'badge_rule_conditions', mutable: true },
  { name: 'badge_assignments', mutable: true, createdSource: 'awarded_at', updatedSources: ['revoked_at', 'awarded_at'] },
  { name: 'organizations', mutable: true }, { name: 'teams', mutable: true },
  { name: 'organization_memberships', mutable: true, createdSource: 'joined_at' },
  { name: 'team_memberships', mutable: false },
  { name: 'subscription_plans', mutable: true }, { name: 'subscriptions', mutable: true },
  { name: 'prompt_reuse_permissions', mutable: true },
  { name: 'prompt_provenance', mutable: false, createdSource: 'imported_at' },
  { name: 'support_settings', mutable: true }, { name: 'support_contributions', mutable: true },
  { name: 'support_refunds', mutable: false }, { name: 'internal_mail_preferences', mutable: true },
  { name: 'internal_mail_outbox', mutable: true },
] as const;

const literal = (value: string) => `'${value.replaceAll("'", "''")}'`;
export function postgresTimestampStatements(namespace: string) {
  return timestampEntities.map(entity => {
    const source = 'createdSource' in entity ? literal(entity.createdSource) : 'NULL';
    const sources = 'updatedSources' in entity ? entity.updatedSources : ['created_at'];
    return `SELECT public.axly_install_entity_timestamps(${literal(namespace)},${literal(entity.name)},${source},ARRAY[${sources.map(literal).join(',')}],${entity.mutable});`;
  });
}
export async function installPostgresTimestamps(pool: { query(sql: string): Promise<unknown> }, namespace: string) {
  // Workspace provisioning runs over remote database links too: one round trip.
  await pool.query(postgresTimestampStatements(namespace).join('\n'));
}

export function installSqliteTimestamps(database: DatabaseSync) {
  const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
  const names = new Set(database.prepare("SELECT name FROM main.sqlite_master WHERE type='table'").all().map(row => row.name));
  for (const entity of timestampEntities) {
    if (!names.has(entity.name)) continue;
    const table = quote(entity.name);
    const columns = new Set(database.prepare(`PRAGMA main.table_info(${table})`).all().map(row => String(row.name)));
    if (!columns.has('created_at')) {
      database.exec(`ALTER TABLE main.${table} ADD COLUMN created_at TEXT`);
      if ('createdSource' in entity && columns.has(entity.createdSource)) database.exec(`UPDATE main.${table} SET created_at=${quote(entity.createdSource)}`);
      columns.add('created_at');
    }
    if (entity.mutable && !columns.has('updated_at')) {
      database.exec(`ALTER TABLE main.${table} ADD COLUMN updated_at TEXT`);
      const sources = ('updatedSources' in entity ? entity.updatedSources : ['created_at']).filter(name => columns.has(name));
      if (sources.length) database.exec(`UPDATE main.${table} SET updated_at=COALESCE(${sources.map(quote).join(',')},NULL)`);
      columns.add('updated_at');
    }
    // AFTER triggers also cover old SQLite tables whose ALTER cannot add dynamic defaults.
    database.exec(`CREATE TRIGGER IF NOT EXISTS ${quote(entity.name + '_entity_created')} AFTER INSERT ON main.${table}
      WHEN NEW.created_at IS NULL${entity.mutable ? ' OR NEW.updated_at IS NULL' : ''}
      BEGIN UPDATE ${table} SET created_at=COALESCE(NEW.created_at,now())${entity.mutable ? ',updated_at=COALESCE(NEW.updated_at,now())' : ''} WHERE rowid=NEW.rowid; END;`);
    if (entity.mutable) {
      const fields = [...columns].filter(name => name !== 'updated_at');
      const changed = fields.map(name => `NEW.${quote(name)} IS NOT OLD.${quote(name)}`).join(' OR ');
      database.exec(`CREATE TRIGGER IF NOT EXISTS ${quote(entity.name + '_entity_updated')} AFTER UPDATE ON main.${table}
        WHEN NEW.updated_at IS OLD.updated_at AND (${changed})
        BEGIN UPDATE ${table} SET updated_at=now() WHERE rowid=NEW.rowid; END;`);
    }
  }
}
