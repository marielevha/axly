import { NextResponse } from "next/server";
import type { AuthzStore } from "../../../lib/authz/store";

export async function handle(
  store: AuthzStore,
  method: string,
  slug: string[],
  body: any,
): Promise<{ status: number; json: any }> {
  const [a, b, c] = slug;

  if (method === "GET" && a === "permissions")
    return { status: 200, json: { permissions: await store.listPermissions() } };

  if (method === "POST" && a === "permissions") {
    await store.addOwnerPermission(body.key, body.description ?? "");
    return { status: 200, json: { ok: true } };
  }

  if (method === "GET" && a === "roles" && !b) {
    const roles = await store.listRoles();
    const withPerms = await Promise.all(
      roles.map(async (r) => ({ ...r, permissionKeys: await store.rolePermissions(r.id) })),
    );
    return { status: 200, json: { roles: withPerms } };
  }

  if (method === "POST" && a === "roles" && !b) {
    const role = await store.createRole(body.name, body.description ?? "", !!body.isDefault);
    return { status: 200, json: { role } };
  }

  if (method === "PUT" && a === "roles" && b && c === "permissions") {
    await store.setRolePermissions(b, body.permissionKeys ?? []);
    return { status: 200, json: { ok: true } };
  }

  if (method === "GET" && a === "users")
    return { status: 200, json: { users: await store.listUsers() } };

  if (method === "PUT" && a === "users" && b && c === "roles") {
    for (const roleId of body.add ?? []) await store.assignRole(b, roleId);
    for (const roleId of body.remove ?? []) await store.removeRole(b, roleId);
    return { status: 200, json: { ok: true } };
  }

  // Roles confirmed in Digicraft's chat: replace the app's roles with them.
  if (method === "PUT" && a === "roles" && b === "sync") {
    const roles = Array.isArray(body?.roles) ? body.roles : null;
    if (!roles || roles.some((r: any) => typeof r?.name !== "string" || !r.name.trim()))
      return { status: 400, json: { error: "Expected { roles: [{ name, description }] }" } };
    const synced = await store.syncRoles(
      roles.map((r: any) => ({ name: r.name.trim(), description: typeof r.description === "string" ? r.description : "" })),
    );
    return { status: 200, json: { roles: synced } };
  }

  // Access & roles in Digicraft: who may use the app, by email.
  if (method === "GET" && a === "access")
    return {
      status: 200,
      json: { access: await store.listAccess(), roles: await store.listRoles(), testRoles: await store.listTestRoles() },
    };

  // The role someone tests the preview with; never copied to the deployed app.
  if (method === "PUT" && a === "test-role") {
    const { email, roleId } = body ?? {};
    if (typeof email !== "string" || !email.includes("@") || (roleId != null && typeof roleId !== "string"))
      return { status: 400, json: { error: "Expected { email, roleId }" } };
    if (roleId && !(await store.listRoles()).some((r) => r.id === roleId))
      return { status: 400, json: { error: "Unknown role" } };
    await store.setTestRole(email, roleId ?? null);
    return { status: 200, json: { ok: true } };
  }

  if (method === "PUT" && a === "access") {
    const { email, hasAccess, roleId, always } = body ?? {};
    if (typeof email !== "string" || !email.includes("@") || typeof hasAccess !== "boolean" ||
        (roleId != null && typeof roleId !== "string"))
      return { status: 400, json: { error: "Expected { email, hasAccess, roleId, always? }" } };
    if (roleId && !(await store.listRoles()).some((r) => r.id === roleId))
      return { status: 400, json: { error: "Unknown role" } };
    await store.setAccess({ email, hasAccess, roleId: roleId ?? null, always: always === true });
    return { status: 200, json: { ok: true } };
  }

  return { status: 404, json: { error: "not found" } };
}

export function guard(req: Request): NextResponse | null {
  const token = req.headers.get("x-authz-token");
  if (!token || token !== process.env.DIGICRAFT_AUTHZ_ADMIN_TOKEN)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return null;
}
