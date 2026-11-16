export interface PermissionDef { key: string; description: string; group: string }
export interface PermissionRow { key: string; description: string; source: "app" | "owner"; active: boolean }
export interface RoleRow { id: string; name: string; description: string; isDefault: boolean }
export interface UserRow { id: string; email: string | null; name: string | null; roleIds: string[] }
/**
 * Who may use the app, by email, so the owner can set it before someone's
 * first sign-in. `always`: the project owner or an org admin, whom Digicraft
 * keeps let in. Emails are stored lowercase.
 */
export interface AccessRow { email: string; hasAccess: boolean; roleId: string | null; always: boolean }
export interface RoleInput { name: string; description: string }
/** The role someone tests the preview with (Digicraft's Access & roles), by email. */
export interface TestRoleRow { email: string; roleId: string }

/**
 * A preview, not the deployed app (DIGICRAFT_APP_ENV, set by Digicraft). Only
 * there does a test role stand in for the role someone was given.
 */
export function inPreview(): boolean {
  return process.env.DIGICRAFT_APP_ENV === "preview";
}

export interface AuthzStore {
  ensureSchema(): Promise<void>;
  listPermissions(): Promise<PermissionRow[]>;
  upsertAppPermission(key: string, description: string): Promise<void>;
  setPermissionActive(key: string, active: boolean): Promise<void>;
  addOwnerPermission(key: string, description: string): Promise<void>;
  listRoles(): Promise<RoleRow[]>;
  createRole(name: string, description: string, isDefault: boolean): Promise<RoleRow>;
  defaultRoleIds(): Promise<string[]>;
  setRolePermissions(roleId: string, permKeys: string[]): Promise<void>;
  rolePermissions(roleId: string): Promise<string[]>;
  upsertUser(sub: string, email: string | null, name: string | null): Promise<string>;
  findUserIdBySub(sub: string): Promise<string | null>;
  assignRole(userId: string, roleId: string): Promise<void>;
  removeRole(userId: string, roleId: string): Promise<void>;
  listUsers(): Promise<UserRow[]>;
  userPermissionKeys(userId: string): Promise<string[]>;
  /** Make the roles exactly these (matched by name); roles not listed are deleted. */
  syncRoles(roles: RoleInput[]): Promise<RoleRow[]>;
  listAccess(): Promise<AccessRow[]>;
  setAccess(row: AccessRow): Promise<void>;
  /**
   * The access row of this email, with its role's name; null when there is none.
   * In a preview, a test role set for the email stands in for it.
   */
  accessFor(email: string): Promise<{ hasAccess: boolean; always: boolean; role: string | null } | null>;
  listTestRoles(): Promise<TestRoleRow[]>;
  /** null clears it: the preview then uses the role they were given. */
  setTestRole(email: string, roleId: string | null): Promise<void>;
}

export async function reconcile(store: AuthzStore, manifest: PermissionDef[]): Promise<void> {
  await store.ensureSchema();
  const existing = await store.listPermissions();
  const manifestKeys = new Set(manifest.map((m) => m.key));
  for (const m of manifest) await store.upsertAppPermission(m.key, m.description);
  for (const p of existing) {
    if (p.source === "app" && !manifestKeys.has(p.key) && p.active) await store.setPermissionActive(p.key, false);
    if (p.source === "app" && manifestKeys.has(p.key) && !p.active) await store.setPermissionActive(p.key, true);
  }
}

// In-memory implementation (used in tests; the runtime uses createPgAuthzStore).
export function createMemoryStore(): AuthzStore {
  const perms = new Map<string, PermissionRow>();
  const roles = new Map<string, RoleRow>();
  const rolePerms = new Map<string, Set<string>>();
  const users = new Map<string, { id: string; sub: string; email: string | null; name: string | null }>();
  const userRoles = new Map<string, Set<string>>();
  const access = new Map<string, AccessRow>();
  const testRoles = new Map<string, string>();
  let seq = 0;
  const id = () => `id-${++seq}`;
  return {
    async ensureSchema() {},
    async listPermissions() { return [...perms.values()]; },
    async upsertAppPermission(key, description) {
      const cur = perms.get(key);
      if (cur && cur.source === "owner") return;
      perms.set(key, { key, description, source: "app", active: true });
    },
    async setPermissionActive(key, active) { const p = perms.get(key); if (p) p.active = active; },
    async addOwnerPermission(key, description) { perms.set(key, { key, description, source: "owner", active: true }); },
    async listRoles() { return [...roles.values()]; },
    async createRole(name, description, isDefault) { const r = { id: id(), name, description, isDefault }; roles.set(r.id, r); rolePerms.set(r.id, new Set()); return r; },
    async defaultRoleIds() { return [...roles.values()].filter((r) => r.isDefault).map((r) => r.id); },
    async setRolePermissions(roleId, permKeys) { rolePerms.set(roleId, new Set(permKeys)); },
    async rolePermissions(roleId) { return [...(rolePerms.get(roleId) ?? [])]; },
    async upsertUser(sub, email, name) {
      const found = [...users.values()].find((u) => u.sub === sub);
      if (found) { found.email = email; found.name = name; return found.id; }
      const u = { id: id(), sub, email, name }; users.set(u.id, u); userRoles.set(u.id, new Set()); return u.id;
    },
    async findUserIdBySub(sub) { return [...users.values()].find((u) => u.sub === sub)?.id ?? null; },
    async assignRole(userId, roleId) { const set = userRoles.get(userId) ?? new Set<string>(); set.add(roleId); userRoles.set(userId, set); },
    async removeRole(userId, roleId) { userRoles.get(userId)?.delete(roleId); },
    async listUsers() { return [...users.values()].map((u) => ({ id: u.id, email: u.email, name: u.name, roleIds: [...(userRoles.get(u.id) ?? [])] })); },
    async userPermissionKeys(userId) {
      const keys = new Set<string>();
      const roleIds = new Set(userRoles.get(userId) ?? []);
      const email = users.get(userId)?.email?.toLowerCase();
      const a = email ? access.get(email) : undefined;
      const test = email && inPreview() ? testRoles.get(email) : undefined;
      if (test) roleIds.add(test);
      else if (a?.hasAccess && a.roleId) roleIds.add(a.roleId);
      for (const roleId of roleIds) for (const k of rolePerms.get(roleId) ?? []) if (perms.get(k)?.active) keys.add(k);
      return [...keys];
    },
    async syncRoles(input) {
      const wanted = new Map(input.map((r) => [r.name.toLowerCase(), r]));
      for (const r of [...roles.values()]) {
        if (wanted.has(r.name.toLowerCase())) continue;
        roles.delete(r.id);
        for (const a of access.values()) if (a.roleId === r.id) a.roleId = null;
        for (const [email, roleId] of [...testRoles]) if (roleId === r.id) testRoles.delete(email);
        for (const set of userRoles.values()) set.delete(r.id);
      }
      for (const r of input) {
        const cur = [...roles.values()].find((x) => x.name.toLowerCase() === r.name.toLowerCase());
        if (cur) { cur.name = r.name; cur.description = r.description; }
        else { const row = { id: id(), name: r.name, description: r.description, isDefault: false }; roles.set(row.id, row); rolePerms.set(row.id, new Set()); }
      }
      return [...roles.values()];
    },
    async listAccess() { return [...access.values()].map((a) => ({ ...a })); },
    async setAccess(row) { const email = row.email.toLowerCase(); access.set(email, { ...row, email }); },
    async accessFor(email) {
      const a = access.get(email.toLowerCase());
      const test = inPreview() ? testRoles.get(email.toLowerCase()) : undefined;
      if (test) return { hasAccess: true, always: !!a?.always, role: roles.get(test)?.name ?? null };
      if (!a) return null;
      return { hasAccess: a.hasAccess, always: a.always, role: a.roleId ? roles.get(a.roleId)?.name ?? null : null };
    },
    async listTestRoles() { return [...testRoles].map(([email, roleId]) => ({ email, roleId })); },
    async setTestRole(email, roleId) {
      if (roleId) testRoles.set(email.toLowerCase(), roleId);
      else testRoles.delete(email.toLowerCase());
    },
  };
}
