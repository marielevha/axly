import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sql } from "drizzle-orm";
import { requireAdmin, NO_STORE } from "@/lib/studio";

export const dynamic = "force-dynamic";

/** GET ?q= — members (for manual awards and single-member tests). */
export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if ("response" in auth) return auth.response;
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().toLowerCase().slice(0, 80);
  const res = await db.execute<{ email: string; name: string; color: string | null }>(sql`
    SELECT email, name, color FROM profiles
    WHERE ${q ? sql`(lower(email) LIKE ${"%" + q + "%"} OR lower(name) LIKE ${"%" + q + "%"})` : sql`true`}
    ORDER BY (email LIKE '%@example.com'), name
    LIMIT 30
  `);
  return NextResponse.json(
    { users: res.rows.map((r) => ({ email: r.email, name: r.name, color: r.color, demo: r.email.toLowerCase().endsWith("@example.com") })) },
    { headers: NO_STORE },
  );
}
