import type { Pool } from "pg";
import { inPreview, type AccessRow, type AuthzStore, type PermissionRow, type RoleRow, type TestRoleRow, type UserRow } from "./store";

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS app_users (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  keycloak_sub text UNIQUE NOT NULL,
  email text, name text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS app_roles (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name text UNIQUE NOT NULL, description text NOT NULL DEFAULT '',
  is_default boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS app_permissions (
  key text PRIMARY KEY, description text NOT NULL DEFAULT '',
  source text NOT NULL DEFAULT 'app', active boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS app_role_permissions (
  role_id text NOT NULL REFERENCES app_roles(id) ON DELETE CASCADE,
  permission_key text NOT NULL REFERENCES app_permissions(key) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_key)
);
CREATE TABLE IF NOT EXISTS app_user_roles (
  user_id text NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  role_id text NOT NULL REFERENCES app_roles(id) ON DELETE CASCADE,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role_id)
);
CREATE TABLE IF NOT EXISTS app_access (
  email text PRIMARY KEY,
  role_id text REFERENCES app_roles(id) ON DELETE SET NULL,
  has_access boolean NOT NULL DEFAULT false,
  always boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- The role someone tests the preview with. A row made only for it has no
-- access set (access_set false), so it is never taken for access given.
ALTER TABLE app_access ADD COLUMN IF NOT EXISTS test_role_id text REFERENCES app_roles(id) ON DELETE SET NULL;
ALTER TABLE app_access ADD COLUMN IF NOT EXISTS access_set boolean NOT NULL DEFAULT true;
`;

/**
 * Tables this module creates itself, outside db/schema.ts. Digicraft lists them
 * in drizzle.config's tablesFilter, or the preview schema sync would see them as
 * tables to drop and stop on its data-loss prompt.
 */
export const AUTHZ_TABLES = ["app_users", "app_roles", "app_permissions", "app_role_permissions", "app_user_roles", "app_access"];

export function createPgAuthzStore(pool: Pool): AuthzStore {
  const q = (text: string, params?: any[]) => pool.query(text, params);
  return {
    async ensureSchema() { await q(SCHEMA_SQL); },
    async listPermissions(): Promise<PermissionRow[]> {
      const r = await q(`SELECT key, description, source, active FROM app_permissions`);
      return r.rows;
    },
    async upsertAppPermission(key, description) {
      await q(
        `INSERT INTO app_permissions (key, description, source, active) VALUES ($1,$2,'app',true)
         ON CONFLICT (key) DO UPDATE SET description=EXCLUDED.description, active=true WHERE app_permissions.source='app'`,
        [key, description],
      );
    },
    async setPermissionActive(key, active) { await q(`UPDATE app_permissions SET active=$2 WHERE key=$1`, [key, active]); },
    async addOwnerPermission(key, description) {
      // Matches the in-memory store: an owner-declared key takes precedence and
      // is (re)marked source='owner', active=true even if it previously existed as 'app'.
      await q(`INSERT INTO app_permissions (key, description, source, active) VALUES ($1,$2,'owner',true)
               ON CONFLICT (key) DO UPDATE SET description=EXCLUDED.description, source='owner', active=true`, [key, description]);
    },
    async listRoles(): Promise<RoleRow[]> {
      const r = await q(`SELECT id, name, description, is_default AS "isDefault" FROM app_roles ORDER BY name`);
      return r.rows;
    },
    async createRole(name, description, isDefault): Promise<RoleRow> {
      const r = await q(`INSERT INTO app_roles (name, description, is_default) VALUES ($1,$2,$3)
                         RETURNING id, name, description, is_default AS "isDefault"`, [name, description, isDefault]);
      return r.rows[0];
    },
    async defaultRoleIds() { const r = await q(`SELECT id FROM app_roles WHERE is_default=true`); return r.rows.map((x: any) => x.id); },
    async setRolePermissions(roleId, permKeys) {
      // Atomic replace: a concurrent reader must never see a momentarily-empty set.
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query(`DELETE FROM app_role_permissions WHERE role_id=$1`, [roleId]);
        for (const k of permKeys) {
          await client.query(`INSERT INTO app_role_permissions (role_id, permission_key) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [roleId, k]);
        }
        await client.query("COMMIT");
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
      }
    },
    async rolePermissions(roleId) { const r = await q(`SELECT permission_key FROM app_role_permissions WHERE role_id=$1`, [roleId]); return r.rows.map((x: any) => x.permission_key); },
    async upsertUser(sub, email, name) {
      const r = await q(`INSERT INTO app_users (keycloak_sub, email, name) VALUES ($1,$2,$3)
                         ON CONFLICT (keycloak_sub) DO UPDATE SET email=EXCLUDED.email, name=EXCLUDED.name RETURNING id`, [sub, email, name]);
      return r.rows[0].id;
    },
    async findUserIdBySub(sub) { const r = await q(`SELECT id FROM app_users WHERE keycloak_sub=$1`, [sub]); return r.rows[0]?.id ?? null; },
    async assignRole(userId, roleId) { await q(`INSERT INTO app_user_roles (user_id, role_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [userId, roleId]); },
    async removeRole(userId, roleId) { await q(`DELETE FROM app_user_roles WHERE user_id=$1 AND role_id=$2`, [userId, roleId]); },
    async listUsers(): Promise<UserRow[]> {
      const r = await q(`SELECT u.id, u.email, u.name, COALESCE(array_agg(ur.role_id) FILTER (WHERE ur.role_id IS NOT NULL), '{}') AS "roleIds"
                         FROM app_users u LEFT JOIN app_user_roles ur ON ur.user_id=u.id GROUP BY u.id ORDER BY u.email`);
      return r.rows;
    },
    async userPermissionKeys(userId) {
      // Roles granted to the user, plus the role the owner gave their email.
      const r = await q(`SELECT DISTINCT rp.permission_key FROM (
                           SELECT ur.role_id FROM app_user_roles ur WHERE ur.user_id=$1
                           UNION
                           SELECT CASE WHEN $2 AND a.test_role_id IS NOT NULL THEN a.test_role_id
                                       WHEN a.has_access THEN a.role_id END AS role_id
                           FROM app_users u JOIN app_access a ON a.email=lower(u.email)
                           WHERE u.id=$1
                         ) roles
                         JOIN app_role_permissions rp ON rp.role_id=roles.role_id
                         JOIN app_permissions p ON p.key=rp.permission_key AND p.active=true`, [userId, inPreview()]);
      return r.rows.map((x: any) => x.permission_key);
    },
    async syncRoles(input): Promise<RoleRow[]> {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query(`DELETE FROM app_roles WHERE lower(name) <> ALL($1::text[])`, [input.map((r) => r.name.toLowerCase())]);
        for (const r of input) {
          const upd = await client.query(`UPDATE app_roles SET name=$1, description=$2 WHERE lower(name)=lower($1)`, [r.name, r.description]);
          if (upd.rowCount === 0) await client.query(`INSERT INTO app_roles (name, description) VALUES ($1,$2)`, [r.name, r.description]);
        }
        await client.query("COMMIT");
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
      }
      const r = await q(`SELECT id, name, description, is_default AS "isDefault" FROM app_roles ORDER BY name`);
      return r.rows;
    },
    async listAccess(): Promise<AccessRow[]> {
      const r = await q(`SELECT email, has_access AS "hasAccess", role_id AS "roleId", always FROM app_access WHERE access_set ORDER BY email`);
      return r.rows;
    },
    async setAccess(row) {
      await q(`INSERT INTO app_access (email, has_access, role_id, always, access_set, updated_at) VALUES (lower($1),$2,$3,$4,true,now())
               ON CONFLICT (email) DO UPDATE SET has_access=EXCLUDED.has_access, role_id=EXCLUDED.role_id,
               always=EXCLUDED.always, access_set=true, updated_at=now()`, [row.email, row.hasAccess, row.roleId, row.always]);
    },
    async accessFor(email) {
      // In a preview, the test role (if any) stands in for the role given.
      const r = await q(`SELECT (a.has_access OR ($2 AND t.id IS NOT NULL)) AS "hasAccess", a.always,
                                CASE WHEN $2 AND t.id IS NOT NULL THEN t.name ELSE r.name END AS role
                         FROM app_access a
                         LEFT JOIN app_roles r ON r.id=a.role_id
                         LEFT JOIN app_roles t ON t.id=a.test_role_id
                         WHERE a.email=lower($1)`, [email, inPreview()]);
      return r.rows[0] ?? null;
    },
    async listTestRoles(): Promise<TestRoleRow[]> {
      const r = await q(`SELECT email, test_role_id AS "roleId" FROM app_access WHERE test_role_id IS NOT NULL ORDER BY email`);
      return r.rows;
    },
    async setTestRole(email, roleId) {
      await q(`INSERT INTO app_access (email, test_role_id, access_set, updated_at) VALUES (lower($1),$2,false,now())
               ON CONFLICT (email) DO UPDATE SET test_role_id=EXCLUDED.test_role_id, updated_at=now()`, [email, roleId]);
    },
  };
}
