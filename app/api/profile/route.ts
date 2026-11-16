import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { profiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getCurrentUser, ensureProfile, errText } from "@/lib/server-user";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request) {
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, "Connexion requise.", "Sign in required.") }, { status: 401 });
  await ensureProfile(user);
  const b = (await req.json()) as { name?: string; team?: string; title?: string };
  const updates: Record<string, unknown> = {};
  if (b.name !== undefined && b.name.trim()) updates.name = b.name.trim().slice(0, 60);
  if (b.team !== undefined) updates.team = b.team.trim().slice(0, 40);
  if (b.title !== undefined) updates.title = b.title.trim().slice(0, 60);
  if (Object.keys(updates).length > 0) {
    await db.update(profiles).set(updates).where(eq(profiles.email, user.email));
  }
  return NextResponse.json({ ok: true });
}
