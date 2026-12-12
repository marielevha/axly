import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { challenges } from "@/db/schema";
import { requireAdmin, bad, NO_STORE } from "@/lib/studio";
import { listStudioChallenges, parseChallenge } from "@/lib/challenges";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if ("response" in auth) return auth.response;
  return NextResponse.json({ challenges: await listStudioChallenges() }, { headers: NO_STORE });
}

export async function POST(req: Request) {
  const auth = await requireAdmin(req);
  if ("response" in auth) return auth.response;
  const parsed = parseChallenge(((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>, auth.lang);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const [row] = await db
    .insert(challenges)
    .values({ ...parsed.value, status: "active", createdBy: auth.user.email })
    .returning({ id: challenges.id });
  return NextResponse.json({ id: row.id }, { status: 201 });
}
