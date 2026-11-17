import { Pool } from "pg";
import type { AuthzStore } from "./store";
import { createPgAuthzStore } from "./pg-store";
import { reconcile } from "./store";
import { PERMISSIONS } from "./permissions";
import { getIdentityPool as getDatabasePool } from '@/lib/db';

export type Identity = { sub: string; email: string | null; name: string | null };

let _pool: Pool | null = null;
let _store: AuthzStore | null = null;

export function getStore(): AuthzStore {
  if (_store) return _store;
  _pool = getDatabasePool();
  _store = createPgAuthzStore(_pool);
  return _store;
}

export async function syncRegistry(store: AuthzStore = getStore()): Promise<void> {
  await reconcile(store, PERMISSIONS);
}

// Tables and permission registry, once per process, before the first read.
let _ready: Promise<void> | null = null;
async function readyStore(): Promise<AuthzStore> {
  const store = getStore();
  _ready ??= syncRegistry(store).catch((e) => { _ready = null; throw e; });
  await _ready;
  return store;
}

/**
 * Whether this email may use the app at all (Access & roles in Axly):
 * the owner and org admins always, anyone else only with access and a role
 * (with access alone while the app has no roles).
 */
export async function checkAppAccess(email: string | null, store?: AuthzStore): Promise<boolean> {
  if (!email) return false;
  if (!store) {
    const { ensureInternalAuth } = await import('@/lib/auth/internal');
    await ensureInternalAuth();
    const result = await getDatabasePool().query("SELECT u.id FROM internal_users u LEFT JOIN internal_user_state s ON s.user_id=u.id WHERE u.email=$1 AND COALESCE(s.status,'active')='active'", [email]);
    return result.rows.length > 0;
  }
  const s = store ?? (await readyStore());
  const a = await s.accessFor(email);
  if (!a) return false;
  if (a.always) return true;
  // An app without roles limits access only: no role needed then.
  return a.hasAccess && (a.role !== null || (await s.listRoles()).length === 0);
}

type SessionModule = {
  getSessionFromRequest: (req: Request) => Promise<{ sub: string; email: string | null; name: string | null } | null>;
};
// `@/lib/auth/session` resolves to the generated project's session helper at runtime.
// The dynamic import and cast keep the type check valid when this template is dragged
// into Axly's tsc graph by a test import (where `@/` points elsewhere).
async function sessionOf(req: Request) {
  const mod = (await import("@/lib/auth/session")) as unknown as SessionModule;
  return mod.getSessionFromRequest(req);
}

/**
 * The signed-in user and their role in this app, as the owner set it in
 * Axly (Access & roles). `role` is the role's name exactly as confirmed
 * (e.g. "Manager"); null when they have none. Null when nobody is signed in.
 */
export async function getAccess(
  req: Request,
): Promise<{ sub: string; email: string | null; name: string | null; role: string | null } | null> {
  const session = await sessionOf(req);
  if (!session) return null;
  const result = await getDatabasePool().query('SELECT role FROM internal_users WHERE id=$1', [session.sub]);
  return { ...session, role: result.rows[0]?.role ?? null };
}

/** Throws "Authentication required" (401) or "Forbidden" (403) unless the user has one of these roles. */
export async function requireRole(req: Request, ...roles: string[]): Promise<void> {
  const access = await getAccess(req);
  if (!access) throw new Error("Authentication required");
  const wanted = roles.map((r) => r.toLowerCase());
  if (!access.role || !wanted.includes(access.role.toLowerCase())) throw new Error("Forbidden");
}

export async function resolveUser(store: AuthzStore, identity: Identity): Promise<string> {
  const existing = await store.findUserIdBySub(identity.sub);
  if (existing) return existing;
  const userId = await store.upsertUser(identity.sub, identity.email, identity.name);
  for (const roleId of await store.defaultRoleIds()) await store.assignRole(userId, roleId);
  return userId;
}

export async function userPermissions(store: AuthzStore, identity: Identity): Promise<string[]> {
  const userId = await resolveUser(store, identity);
  return store.userPermissionKeys(userId);
}

export async function hasPermission(store: AuthzStore, identity: Identity, perm: string): Promise<boolean> {
  return (await userPermissions(store, identity)).includes(perm);
}

// Server-side guard for route handlers / server actions.
// Uses a dynamic import to avoid resolving @/lib/auth/session at module load time
// (important when this template file is imported from Axly's own vitest context).
export async function requirePermission(req: Request, perm: string): Promise<void> {
  // getSessionFromRequest is async: without the await every check saw a pending
  // promise as the session, with no `sub`, and failed.
  const session = await sessionOf(req);
  if (!session) throw new Error("Authentication required");
  const access = await getAccess(req);
  const ok = access?.role === 'Administrateur' && PERMISSIONS.some(p => p.key === perm);
  if (!ok) throw new Error("Forbidden");
}
