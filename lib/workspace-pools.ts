import { dirname, basename, join } from 'node:path';
import { Pool, type QueryConfig } from 'pg';
import { is } from 'drizzle-orm';
import { PgTable, getTableConfig, PgDialect } from 'drizzle-orm/pg-core';
import * as schema from '@/db/schema';
import { databaseProvider } from '@/lib/database-config';
import { getIdentityPool } from '@/lib/db';
import { SqlitePool } from '@/lib/sqlite-pool';
import { activeWorkspace } from '@/lib/workspace-context';
import { installPostgresTimestamps } from '@/lib/entity-timestamps';
import { restorePromptScope } from '@/lib/soft-delete-schema';

const pools = new Map<string, Pool>();
const provisioning = new Map<string, Promise<void>>();
const q = (value: string): string => `"${value.replaceAll('"', '""')}"`;
declare global { var __axlyWorkspaceRuntimePool: Pool | undefined; }
/** Scoped content must use an RLS-enforcing connection; identity/migrations keep their own pool. */
export function workspaceRuntimePool(): Pool {
  const url = process.env.WORKSPACE_DATABASE_URL;
  if (!url) return getIdentityPool();
  if (!global.__axlyWorkspaceRuntimePool) {
    const parsed = new URL(url);
    if (!['postgres:','postgresql:'].includes(parsed.protocol)) throw new Error('Invalid WORKSPACE_DATABASE_URL');
    global.__axlyWorkspaceRuntimePool = new Pool({connectionString:url,connectionTimeoutMillis:5000,statement_timeout:10000,query_timeout:12000,idle_in_transaction_session_timeout:15000});
    global.__axlyWorkspaceRuntimePool.on('error',()=>{});
  }
  return global.__axlyWorkspaceRuntimePool;
}

export function workspaceSqlitePath(id: string): string {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('Invalid workspace id');
  const root = process.env.SQLITE_PATH ?? '.data/axly.sqlite';
  return join(dirname(root), `${basename(root, '.sqlite')}-workspaces`, `${id}.sqlite`);
}

async function provisionPostgres(id: string): Promise<void> {
  const pool = workspaceRuntimePool();
  const client = await pool.connect();
  const namespace = `workspace_${id.replaceAll('-', '')}`;
  try {
    const identitySql = "SELECT current_database() || '|' || oid::text || '|' || extract(epoch from pg_postmaster_start_time())::text AS identity FROM pg_database WHERE datname=current_database()";
    const [control, content] = await Promise.all([getIdentityPool().query(identitySql), client.query(identitySql)]);
    if (control.rows[0]?.identity !== content.rows[0]?.identity) throw new Error('WORKSPACE_DATABASE_URL must target the same database as DATABASE_URL');
    const role = await client.query('SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user');
    if (role.rows[0]?.rolsuper || role.rows[0]?.rolbypassrls) throw new Error('Teams requires a PostgreSQL runtime role without SUPERUSER or BYPASSRLS');
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [namespace]);
    await client.query(`CREATE SCHEMA IF NOT EXISTS ${q(namespace)}`);
    const dialect = new PgDialect();
    const tables = Object.values(schema).filter(value => is(value, PgTable)).map(value => getTableConfig(value as PgTable));
    for (const table of tables) {
      const columns = table.columns.map(column => {
        let defaultSql = '';
        if (column.default !== undefined) {
          const value = column.default;
          defaultSql = typeof value === 'object' && value !== null && 'queryChunks' in value ? dialect.sqlToQuery(value as Parameters<PgDialect['sqlToQuery']>[0]).sql
            : typeof value === 'boolean' || typeof value === 'number' ? String(value)
            : `'${(typeof value === 'object' ? JSON.stringify(value) : String(value)).replaceAll("'", "''")}'${column.dataType === 'json' ? '::jsonb' : ''}`;
        }
        return `${q(column.name)} ${column.getSQLType()}${column.primary ? ' PRIMARY KEY' : ''}${column.notNull ? ' NOT NULL' : ''}${defaultSql ? ` DEFAULT ${defaultSql}` : ''}`;
      });
      columns.push(`organization_id text NOT NULL DEFAULT '${id}' REFERENCES public.organizations(id) CHECK(organization_id='${id}')`);
      if (table.name === 'prompts') columns.push('access_team_id text');
      await client.query(`CREATE TABLE IF NOT EXISTS ${q(namespace)}.${q(table.name)} (${columns.join(',')})`);
      for (const index of table.indexes) {
        const config = index.config;
        const names = config.columns.map(c => 'name' in c ? q(String(c.name)) : '').filter(Boolean);
        if (names.length) await client.query(`CREATE ${config.unique ? 'UNIQUE ' : ''}INDEX IF NOT EXISTS ${q(config.name!)} ON ${q(namespace)}.${q(table.name)} (${names.join(',')})`);
      }
    }
    await installPostgresTimestamps(client, namespace);
    const policies: string[] = [];
    for (const table of tables) {
      for (const foreignKey of table.foreignKeys) {
        const name = foreignKey.getName(), reference = foreignKey.reference();
        const exists = await client.query('SELECT 1 FROM pg_constraint WHERE conname=$1 AND conrelid=$2::regclass', [name, `${namespace}.${table.name}`]);
        if (!exists.rows.length) await client.query(`ALTER TABLE ${q(namespace)}.${q(table.name)} ADD CONSTRAINT ${q(name)} FOREIGN KEY (${reference.columns.map(c => q(c.name)).join(',')}) REFERENCES ${q(namespace)}.${q(getTableConfig(reference.foreignTable).name)} (${reference.foreignColumns.map(c => q(c.name)).join(',')}) ON DELETE ${foreignKey.onDelete ?? 'NO ACTION'}`);
      }
      const base = `organization_id=current_setting('axly.organization_id',true) AND EXISTS (SELECT 1 FROM public.organization_memberships membership LEFT JOIN public.internal_user_state state ON state.user_id=membership.user_id WHERE membership.organization_id='${id}' AND membership.user_id=current_setting('axly.user_id',true) AND EXISTS (SELECT 1 FROM public.organizations org WHERE org.id=membership.organization_id AND org.status='active') AND membership.status='active' AND membership.role=current_setting('axly.role',true) AND COALESCE(state.status,'active')='active')`;
      let visible = 'true';
      if (table.name === 'prompts') visible = `(author_email=current_setting('axly.user_email',true) OR (status='published' AND visibility='team' AND (access_team_id IS NULL OR access_team_id IN (SELECT team_id FROM public.team_memberships WHERE organization_id='${id}' AND user_id=current_setting('axly.user_id',true)))))`;
      if (['reviews','comments','favorites','prompt_versions','prompt_copies','prompt_views'].includes(table.name)) visible = `prompt_id IN (SELECT id FROM ${q(namespace)}.prompts)`;
      if (table.name === 'comment_reactions') visible = `comment_id IN (SELECT id FROM ${q(namespace)}.comments)`;
      if (table.name === 'collections') visible = `(is_shared OR owner_email=current_setting('axly.user_email',true))`;
      if (table.name === 'collection_prompts') visible = `collection_id IN (SELECT id FROM ${q(namespace)}.collections) AND prompt_id IN (SELECT id FROM ${q(namespace)}.prompts)`;
      if (table.name === 'notifications') visible = `user_email=current_setting('axly.user_email',true)`;
      if (table.name === 'activities') visible = `(prompt_id IS NULL OR prompt_id IN (SELECT id FROM ${q(namespace)}.prompts))`;
      const relation = `${q(namespace)}.${q(table.name)}`;
      policies.push(`ALTER TABLE ${relation} ENABLE ROW LEVEL SECURITY; ALTER TABLE ${relation} FORCE ROW LEVEL SECURITY`);
      for (const name of ['read_scope','insert_scope','update_scope','delete_scope']) policies.push(`DROP POLICY IF EXISTS ${name} ON ${relation}`);
      policies.push(`CREATE POLICY read_scope ON ${relation} FOR SELECT USING ((${base}) AND (${visible}))`);
      if (table.name === 'activities') {
        policies.push(`DROP POLICY IF EXISTS live_collection_activity ON ${relation}`);
        policies.push(`CREATE POLICY live_collection_activity ON ${relation} AS RESTRICTIVE FOR SELECT USING (type<>'collection' OR collection_id IN (SELECT id FROM ${q(namespace)}.collections WHERE deleted_at IS NULL))`);
      }
      if (table.name === 'prompts' || table.name === 'collections') {
        const owner = table.name === 'prompts' ? 'author_email' : 'owner_email';
        policies.push(`DO $check$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='${namespace}.${table.name}'::regclass AND conname='${table.name}_trash_pair') THEN ALTER TABLE ${relation} ADD CONSTRAINT ${table.name}_trash_pair CHECK ((deleted_at IS NULL)=(deleted_by IS NULL)); END IF; END $check$`);
        const moderation = table.name === 'prompts' ? ` OR (current_setting('axly.role',true) IN ('owner','admin','manager') AND status='published' AND visibility='team')` : '';
        policies.push(`DROP POLICY IF EXISTS live_content ON ${relation}`);
        policies.push(`CREATE POLICY live_content ON ${relation} AS RESTRICTIVE FOR SELECT USING (deleted_at IS NULL OR (current_setting('axly.trash_mode',true)='1' AND (${owner}=current_setting('axly.user_email',true)${moderation})))`);
        if (table.name === 'prompts') {
          policies.push(`DROP POLICY IF EXISTS restore_content ON ${relation}`);
          policies.push(`CREATE POLICY restore_content ON ${relation} FOR SELECT USING (${restorePromptScope})`);
        }
      }
      const writable = `(${base}) AND current_setting('axly.role',true)<>'viewer'`;
      const insertable = table.name === 'profiles' ? `(${base}) AND email=current_setting('axly.user_email',true)` : table.name === 'prompt_views' ? `(${base}) AND user_email=current_setting('axly.user_email',true)` : writable;
      policies.push(`CREATE POLICY insert_scope ON ${relation} FOR INSERT WITH CHECK ((${insertable})${['reviews','comments','favorites','prompt_versions','prompt_copies','prompt_views','comment_reactions','collection_prompts'].includes(table.name) ? ` AND (${visible})` : ''})`);
      policies.push(`CREATE POLICY update_scope ON ${relation} FOR UPDATE USING ((${writable}) AND (${visible})) WITH CHECK (${writable})`);
      policies.push(`CREATE POLICY delete_scope ON ${relation} FOR DELETE USING ((${writable}) AND (${visible}))`);
    }
    // Preserve the same policies and transaction while avoiding hundreds of remote round trips.
    await client.query(policies.join(';'));
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

export async function workspacePool(id: string): Promise<Pool> {
  const existing = pools.get(id);
  if (existing) return existing;
  if (databaseProvider === 'sqlite') {
    const pool = new SqlitePool(workspaceSqlitePath(id), id) as unknown as Pool;
    pools.set(id, pool);
    return pool;
  }
  let provision = provisioning.get(id);
  if (!provision) { provision = provisionPostgres(id).catch(error => { provisioning.delete(id); throw error; }); provisioning.set(id, provision); }
  await provision;
  const namespace = `workspace_${id.replaceAll('-', '')}`;
  const pool = {
    async query(config: string | QueryConfig, params?: unknown[]) {
      const context = activeWorkspace();
      if (!context || context.id !== id) throw new Error('Workspace context mismatch');
      const client = await workspaceRuntimePool().connect();
      try {
        await client.query('BEGIN');
        await client.query(`SET LOCAL search_path TO ${q(namespace)},pg_catalog`);
        for (const [key, value] of Object.entries({ 'axly.organization_id': id, 'axly.user_id': context.userId, 'axly.user_email': context.email, 'axly.team_ids': JSON.stringify(context.teamIds), 'axly.role': context.role })) await client.query('SELECT set_config($1,$2,true)', [key, value]);
        const result = await client.query(config, params);
        await client.query('COMMIT');
        return result;
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      finally { client.release(); }
    },
  } as unknown as Pool;
  pools.set(id, pool);
  return pool;
}
