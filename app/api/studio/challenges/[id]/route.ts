import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { challenges } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { requireAdmin, bad } from "@/lib/studio";
import { parseChallenge } from "@/lib/challenges";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** PATCH — edit a challenge, or { status: "archived" | "active" }. */
export async function PATCH(req: Request, { params }: Params) {
  const auth = await requireAdmin(req);
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  if (b.status === "archived" || b.status === "active") {
    await db.update(challenges).set({ status: b.status }).where(eq(challenges.id, id));
    return NextResponse.json({ ok: true });
  }
  const parsed = parseChallenge(b, auth.lang);
  if ("error" in parsed) return bad(auth.lang, parsed.error!, parsed.error!);
  await db.update(challenges).set(parsed.value).where(eq(challenges.id, id));
  return NextResponse.json({ ok: true });
}

/** DELETE — only when no prompt was attached; otherwise archive it. */
export async function DELETE(req: Request, { params }: Params) {
  const auth = await requireAdmin(req);
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const used = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM prompts WHERE challenge_id = ${id}::uuid`);
  if ((used.rows[0]?.n ?? 0) > 0)
    return bad(auth.lang, "Des prompts participent à ce défi : archivez-le plutôt.", "Prompts take part in this challenge: archive it instead.", 409);
  await db.delete(challenges).where(eq(challenges.id, id));
  return NextResponse.json({ ok: true });
}
