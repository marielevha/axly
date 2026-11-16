import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/studio";
import { simulateRule } from "@/lib/badge-engine";

export const dynamic = "force-dynamic";

/** POST — "Tester les critères": who would get the badge today. Never awards anything. */
export async function POST(req: Request) {
  const auth = await requireAdmin(req);
  if ("response" in auth) return auth.response;
  const b = (await req.json().catch(() => ({}))) as {
    tree?: unknown;
    repeatable?: boolean;
    repeatPeriod?: string;
    startsAt?: string | null;
    endsAt?: string | null;
    userEmail?: string | null;
  };
  const repeatPeriod = b.repeatable && (b.repeatPeriod === "weekly" || b.repeatPeriod === "monthly") ? b.repeatPeriod : "none";
  const result = await simulateRule({
    tree: b.tree,
    lang: auth.lang,
    repeatPeriod,
    startsAt: b.startsAt ?? null,
    endsAt: b.endsAt ?? null,
    userEmail: typeof b.userEmail === "string" && b.userEmail.includes("@") ? b.userEmail.slice(0, 200) : null,
  });
  return NextResponse.json(result, { headers: { "cache-control": "no-store" } });
}
