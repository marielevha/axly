import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/studio";
import { evaluateUsers } from "@/lib/badge-engine";

export const dynamic = "force-dynamic";

/**
 * POST { badgeId?, revoke? } — re-evaluates every member now.
 * Without `revoke`, it only awards newly eligible members (like the periodic run).
 */
export async function POST(req: Request) {
  const auth = await requireAdmin(req);
  if ("response" in auth) return auth.response;
  const b = (await req.json().catch(() => ({}))) as { badgeId?: string; revoke?: boolean };
  const res = await evaluateUsers(null, {
    trigger: "recompute",
    lang: auth.lang,
    badgeIds: b.badgeId ? [b.badgeId] : undefined,
    revokeUnmet: b.revoke === true,
  });
  const awarded = Array.from(res.values()).reduce((s, k) => s + k.length, 0);
  return NextResponse.json({ ok: true, awarded, members: res.size });
}
