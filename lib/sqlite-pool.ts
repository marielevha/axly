import { SYSTEM_RESERVED_NICKNAMES } from '@/lib/reserved-nicknames';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { is } from 'drizzle-orm';
import { PgTable, getTableConfig, PgDialect } from 'drizzle-orm/pg-core';
import * as schema from '@/db/schema';
import { activeWorkspace } from '@/lib/workspace-context';
import { installSqliteTimestamps } from '@/lib/entity-timestamps';
import { installSqliteSoftDelete } from '@/lib/soft-delete-schema';

const quote = (name: string): string => `"${name.replaceAll('"', '""')}"`;
const jsonColumns = new Set<string>();
const booleanColumns = new Set<string>(['active', 'always', 'hasAccess', 'has_access', 'isDefault', 'is_default', 'access_set']);
const defaults = new Map<string, Map<string, string>>();

/** SQL compatibility is confined here; the original PostgreSQL schema stays authoritative. */
export function sqliteSql(source: string): string {
  return source
    .replace(/\bnow\(\)\s*-\s*interval\s*'(\d+) days'/gi, "strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-$1 days')")
    .replace(/([\w.]+)\s*\+\s*make_interval\(days\s*=>\s*(\$\d+)::int\)/gi, "strftime('%Y-%m-%dT%H:%M:%fZ', $1, '+' || $2 || ' days')")
    .replace(/\(([\w.]+) AT TIME ZONE 'UTC'\)::date/gi, 'date($1)')
    .replace(/FROM generate_series\(date_trunc\('day', now\(\)\) - (\$\d+)::interval, date_trunc\('day', now\(\)\), '1 day'\) AS d\(day\)/gi,
      "FROM (WITH RECURSIVE days(day) AS (SELECT date('now', '-' || $1) UNION ALL SELECT date(day, '+1 day') FROM days WHERE day < date('now')) SELECT day FROM days) d")
    .replace(/date_trunc\('day',\s*([\w.]+)\)/gi, 'date($1)')
    .replace(/to_char\(([^,]+),\s*'YYYY-MM-DD'\)/gi, 'date($1)')
    .replace(/::float\b/gi, '*1.0')
    .replace(/::(?:uuid|int|integer|numeric|text|timestamptz|jsonb|json|date|boolean)(?:\[\])?/gi, '')
    .replace(/\bILIKE\b/gi, 'LIKE')
    .replace(/\bjson_agg\(/gi, 'json_group_array(')
    .replace(/\barray_agg\(/gi, 'json_group_array(')
    .replace(/\bjson_build_object\(/gi, 'json_object(')
    .replace(/'users',\s*x\.users/gi, "'users', json(x.users)")
    .replace(/trim\(both '-' from (regexp_replace\(lower\([\w.]+\), '[^']+', '[^']+', '[^']+'\))\)/gi, "trim($1, '-')")
    .replace(/\bconcat\(/gi, 'pg_concat(')
    .replace(/\bchar_length\(/gi, 'length(')
    .replace(/\bbtrim\(/gi, 'trim(');
}

export class SqlitePool {
  readonly database: DatabaseSync;
  constructor(filename = process.env.SQLITE_PATH ?? '.data/axly.sqlite', readonly organizationId?: string) {
    if (organizationId && !/^[0-9a-f-]{36}$/i.test(organizationId)) throw new Error('Invalid organization identifier');
    // Runtime database files must not be bundled into a deployment artifact.
    const path = filename === ':memory:' ? filename : resolve(/* turbopackIgnore: true */ filename);
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.database = new DatabaseSync(path);
    this.database.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
    this.database.function('gen_random_uuid', () => randomUUID());
    this.database.function('now', () => new Date().toISOString());
    this.database.function('pg_concat', { varargs: true }, (...args) => args.map(v => v ?? '').join(''));
    this.database.function('concat_ws', { varargs: true }, (separator, ...args) => args.filter(v => v !== null).join(String(separator)));
    this.database.function('regexp_replace', { varargs: true }, (value, pattern, replacement, flags) => String(value).replace(new RegExp(String(pattern), String(flags ?? '')), String(replacement)));
    this.initializeSchema();
    if (!this.database.prepare('PRAGMA table_info(profiles)').all().some(column => column.name === 'hide_identity')) {
      this.database.exec('ALTER TABLE profiles ADD COLUMN hide_identity INTEGER NOT NULL DEFAULT 0');
    }
    if (!this.database.prepare('PRAGMA table_info(profiles)').all().some(column => column.name === 'nickname')) {
      this.database.exec('ALTER TABLE profiles ADD COLUMN nickname TEXT');
    }
    this.database.exec('CREATE UNIQUE INDEX IF NOT EXISTS profiles_nickname_unique_idx ON profiles(lower(trim(nickname)))');
    this.database.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS reserved_nicknames_unique_idx ON reserved_nicknames(lower(trim(nickname)));
      CREATE TRIGGER IF NOT EXISTS profiles_reserved_insert BEFORE INSERT ON profiles
      WHEN EXISTS (SELECT 1 FROM reserved_nicknames WHERE lower(trim(nickname))=lower(trim(NEW.nickname)))
      BEGIN SELECT RAISE(ABORT,'Nickname is reserved'); END;
      CREATE TRIGGER IF NOT EXISTS profiles_reserved_update BEFORE UPDATE OF nickname ON profiles
      WHEN EXISTS (SELECT 1 FROM reserved_nicknames WHERE lower(trim(nickname))=lower(trim(NEW.nickname)))
      BEGIN SELECT RAISE(ABORT,'Nickname is reserved'); END;
      CREATE TRIGGER IF NOT EXISTS reserved_nicknames_used BEFORE INSERT ON reserved_nicknames
      WHEN EXISTS (SELECT 1 FROM profiles WHERE lower(trim(nickname))=lower(trim(NEW.nickname)))
      BEGIN SELECT RAISE(ABORT,'Nickname already in use'); END;
    `);
    const reserveSystemNickname = this.database.prepare('INSERT INTO reserved_nicknames(id,nickname,is_system) VALUES (gen_random_uuid(),?,1) ON CONFLICT DO UPDATE SET is_system=1');
    for (const nickname of SYSTEM_RESERVED_NICKNAMES) reserveSystemNickname.run(nickname);
    installSqliteSoftDelete(this.database);
    installSqliteTimestamps(this.database);
    if (organizationId) this.initializeWorkspace();
  }

  private initializeWorkspace(): void {
    const id = this.organizationId!;
    for (const value of Object.values(schema)) {
      if (!is(value, PgTable)) continue;
      const name = getTableConfig(value).name;
      const columns = this.database.prepare(`PRAGMA main.table_info(${quote(name)})`).all();
      if (!columns.some(c => c.name === 'organization_id')) {
        this.database.exec(`ALTER TABLE main.${quote(name)} ADD COLUMN organization_id TEXT NOT NULL DEFAULT '${id}' CHECK(organization_id='${id}');`);
      }
    }
    const promptColumns = this.database.prepare('PRAGMA main.table_info(prompts)').all();
    if (!promptColumns.some(c => c.name === 'access_team_id')) this.database.exec('ALTER TABLE main.prompts ADD COLUMN access_team_id TEXT');
    this.database.function('workspace_user', () => {
      const context = activeWorkspace();
      if (!context || context.id !== id) throw new Error('Workspace context required');
      return context.email;
    });
    this.database.function('workspace_team', teamId => {
      const context = activeWorkspace();
      if (!context || context.id !== id) throw new Error('Workspace context required');
      const member = global.__sqlitePool?.database.prepare('SELECT user_id FROM team_memberships WHERE organization_id=? AND team_id=? AND user_id=?').get(id, String(teamId), context.userId);
      return member ? 1 : 0;
    });
    this.database.function('workspace_trash', () => activeWorkspace()?.trashMode ? 1 : 0);
    this.database.exec(`CREATE TEMP VIEW prompts AS SELECT * FROM main.prompts WHERE
      (deleted_at IS NULL OR workspace_trash()) AND (author_email=workspace_user() OR (status='published' AND visibility='team' AND (access_team_id IS NULL OR workspace_team(access_team_id))));`);
    const children = ['reviews', 'comments', 'prompt_versions', 'favorites', 'prompt_copies', 'prompt_views'];
    for (const name of children) this.database.exec(`CREATE TEMP VIEW ${quote(name)} AS SELECT * FROM main.${quote(name)} WHERE prompt_id IN (SELECT id FROM temp.prompts);`);
    this.database.exec(`CREATE TEMP VIEW comment_reactions AS SELECT * FROM main.comment_reactions WHERE comment_id IN (SELECT id FROM temp.comments);
      CREATE TEMP VIEW collections AS SELECT * FROM main.collections WHERE (deleted_at IS NULL OR workspace_trash()) AND (is_shared OR owner_email=workspace_user());
      CREATE TEMP VIEW collection_prompts AS SELECT * FROM main.collection_prompts WHERE collection_id IN (SELECT id FROM temp.collections) AND prompt_id IN (SELECT id FROM temp.prompts);
      CREATE TEMP VIEW notifications AS SELECT * FROM main.notifications WHERE user_email=workspace_user();
      CREATE TEMP VIEW activities AS SELECT * FROM main.activities WHERE prompt_id IS NULL OR prompt_id IN (SELECT id FROM temp.prompts);`);
  }

  private initializeSchema(): void {
    const dialect = new PgDialect();
    for (const value of Object.values(schema)) {
      if (!is(value, PgTable)) continue;
      const table = getTableConfig(value);
      const columnDefaults = new Map<string, string>();
      defaults.set(table.name, columnDefaults);
      const columns = table.columns.map(column => {
        if (column.dataType === 'json') jsonColumns.add(column.name);
        if (column.dataType === 'boolean') booleanColumns.add(column.name);
        const type = ['number', 'boolean'].includes(column.dataType) ? 'REAL' : 'TEXT';
        let defaultSql = '';
        if (column.default !== undefined) {
          const v = column.default;
          defaultSql = typeof v === 'object' && v !== null && 'queryChunks' in v
            ? sqliteSql(dialect.sqlToQuery(v as Parameters<PgDialect['sqlToQuery']>[0]).sql)
            : typeof v === 'boolean' ? String(Number(v))
            : typeof v === 'number' ? String(v)
            : `'${(typeof v === 'object' ? JSON.stringify(v) : String(v)).replaceAll("'", "''")}'`;
        }
        columnDefaults.set(column.name, defaultSql || 'NULL');
        return `${quote(column.name)} ${type}${column.primary ? ' PRIMARY KEY' : ''}${column.notNull ? ' NOT NULL' : ''}${defaultSql ? ` DEFAULT (${defaultSql})` : ''}`;
      });
      for (const fk of table.foreignKeys) {
        const ref = fk.reference();
        columns.push(`FOREIGN KEY (${ref.columns.map(c => quote(c.name)).join(',')}) REFERENCES ${quote(getTableConfig(ref.foreignTable).name)} (${ref.foreignColumns.map(c => quote(c.name)).join(',')}) ON DELETE ${fk.onDelete ?? 'NO ACTION'}`);
      }
      this.database.exec(`CREATE TABLE IF NOT EXISTS ${quote(table.name)} (${columns.join(',')})`);
      for (const index of table.indexes) {
        const config = index.config;
        const names = config.columns.map(c => 'name' in c ? quote(String(c.name)) : '').filter(Boolean);
        if (names.length) this.database.exec(`CREATE ${config.unique ? 'UNIQUE ' : ''}INDEX IF NOT EXISTS ${quote(config.name!)} ON ${quote(table.name)} (${names.join(',')})`);
      }
    }
  }

  private insertDefaults(sql: string): string {
    const match = sql.match(/^insert into "([^"]+)" \(([^)]+)\) values /i);
    if (!match) return sql;
    const cols = match[2].split(',').map(c => c.trim().replaceAll('"', ''));
    const defs = defaults.get(match[1]);
    let depth = 0, column = 0, quoted = false;
    const prefix = sql.slice(0, match[0].length);
    let rest = '';
    const tail = sql.slice(prefix.length);
    for (let i = 0; i < tail.length; i++) {
      const c = tail[i];
      if (c === "'") { if (quoted && tail[i + 1] === "'") { rest += "''"; i++; continue; } quoted = !quoted; }
      if (!quoted) {
        if (c === '(') { if (depth === 0) column = 0; depth++; }
        if (c === ')') depth--;
        if (c === ',' && depth === 1) column++;
        if (depth === 1 && tail.slice(i).match(/^default\b/i)) { rest += `(${defs?.get(cols[column]) ?? 'NULL'})`; i += 6; continue; }
      }
      rest += c;
    }
    return prefix + rest;
  }

  async query(config: string | { text: string; rowMode?: string }, values: unknown[] = []) {
    return this.querySync(config, values);
  }

  querySync(config: string | { text: string; rowMode?: string }, values: unknown[] = []) {
    const original = typeof config === 'string' ? config : config.text;
    let sql = this.insertDefaults(sqliteSql(original));
    if (this.organizationId) {
      const context = activeWorkspace();
      if (!context || context.id !== this.organizationId) throw new Error('Workspace context mismatch');
      const membership = global.__sqlitePool?.database.prepare(`SELECT m.role FROM organization_memberships m JOIN organizations o ON o.id=m.organization_id LEFT JOIN internal_user_state s ON s.user_id=m.user_id WHERE m.organization_id=? AND m.user_id=? AND m.status='active' AND o.status='active' AND COALESCE(s.status,'active')='active'`).get(context.id, context.userId);
      if (!membership || membership.role !== context.role) throw new Error('Workspace access revoked or role changed');
      // Read policies live in temporary views. Writes target the guarded physical tables.
      sql = sql.replace(/^(\s*(?:insert\s+into|update|delete\s+from))\s+"?(\w+)"?/i, '$1 main."$2"');
    }
    // PostgreSQL's authz schema uses idempotent ALTERs; SQLite checks its catalog instead.
    if (!values.length && sql.includes(';')) {
      for (const part of sql.split(';').map(s => s.replace(/--[^\n]*/g, '').trim()).filter(Boolean)) {
        const alter = part.match(/^ALTER TABLE (\w+) ADD COLUMN IF NOT EXISTS (\w+) (.+)$/is);
        if (alter) {
          const cols = this.database.prepare(`PRAGMA table_info(${quote(alter[1])})`).all();
          if (!cols.some(c => c.name === alter[2])) this.database.exec(`ALTER TABLE ${quote(alter[1])} ADD COLUMN ${quote(alter[2])} ${alter[3]}`);
        } else this.database.exec(part.replace(/DEFAULT (gen_random_uuid\(\)|now\(\))/gi, 'DEFAULT ($1)'));
      }
      if (/\bCREATE TABLE\b/i.test(original)) installSqliteTimestamps(this.database);
      return { rows: [], rowCount: 0 };
    }
    const params: SQLInputValue[] = [];
    sql = sql.replace(/\$(\d+)/g, (_, n: string) => {
      const v = values[Number(n) - 1];
      params.push(v == null ? null : typeof v === 'boolean' ? Number(v) : v instanceof Date ? v.toISOString() : typeof v === 'object' ? JSON.stringify(v) : v as SQLInputValue);
      return '?';
    });
    const statement = this.database.prepare(sql);
    const columns = statement.columns();
    if (!columns.length) { const result = statement.run(...params); if (/\bCREATE TABLE\b/i.test(original)) installSqliteTimestamps(this.database); return { rows: [], rowCount: Number(result.changes) }; }
    const arrayMode = typeof config !== 'string' && config.rowMode === 'array';
    statement.setReturnArrays(true);
    const rows = (statement.all(...params) as unknown as SQLInputValue[][]).map(row => {
      const decoded = row.map((v, i) => {
        const name = columns[i].column ?? columns[i].name;
        if (v !== null && booleanColumns.has(name)) return Boolean(v);
        if (typeof v === 'string' && (jsonColumns.has(name) || ['badges', 'prompts', 'reactions', 'roleIds', 'users'].includes(columns[i].name))) {
          try { return JSON.parse(v) as unknown; } catch { return v; }
        }
        return v;
      });
      return arrayMode ? decoded : Object.fromEntries(columns.map((c, i) => [c.name, decoded[i]]));
    });
    return { rows, rowCount: rows.length };
  }
  async connect(): Promise<this> { return this; }
  release(): void {}
  async end(): Promise<void> { this.database.close(); }
}
