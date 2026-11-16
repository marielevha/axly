import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sql } from "drizzle-orm";
import { ensureSeeded } from "@/lib/seed";
import { requireAdmin, NO_STORE, toIso } from "@/lib/studio";
import { loadStudioBadges, nearlyUnlocked, realMembers } from "@/lib/badge-engine";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if ("response" in auth) return auth.response;
  await ensureSeeded();
  const badges = await loadStudioBadges();
  const members = (await realMembers()).length;
  const recent = await db.execute<{ n: number }>(
    sql`SELECT count(*)::int AS n FROM badge_assignments WHERE status = 'active' AND awarded_at > now() - interval '30 days'`,
  );
  const history = await db.execute<{
    id: string;
    badge_name: string;
    user_email: string;
    user_name: string | null;
    action: string;
    actor: string;
    created_at: string;
  }>(sql`
    SELECT h.id, d.name AS badge_name, h.user_email, pr.name AS user_name, h.action, h.actor, h.created_at
    FROM badge_assignment_history h JOIN badge_definitions d ON d.id = h.badge_id
    LEFT JOIN profiles pr ON pr.email = h.user_email
    ORDER BY h.created_at DESC LIMIT 12
  `);
  const lastRun = await db.execute<{ at: string | null }>(
    sql`SELECT max(created_at)::text AS at FROM badge_evaluation_logs WHERE trigger IN ('periodic', 'recompute')`,
  );

  const active = badges.filter((b) => b.status === "active");
  const pick = (b: (typeof badges)[number]) => ({ id: b.id, name: b.name, holders: b.holders, rarity: b.rarity, design: b.design });
  return NextResponse.json(
    {
      totals: {
        badges: badges.length,
        active: active.length,
        drafts: badges.filter((b) => b.status === "draft").length,
        awards: badges.reduce((s, b) => s + b.awards, 0),
        awards30d: Number(recent.rows[0]?.n ?? 0),
        members,
      },
      mostEarned: [...badges].filter((b) => b.holders > 0).sort((a, b) => b.holders - a.holders).slice(0, 5).map(pick),
      rarest: [...active].filter((b) => b.holders > 0).sort((a, b) => a.holders - b.holders).slice(0, 5).map(pick),
      neverAwarded: active.filter((b) => b.holders === 0).map(pick),
      close: await nearlyUnlocked(auth.lang, 10),
      history: history.rows.map((r) => ({
        id: r.id,
        badgeName: r.badge_name,
        userName: r.user_name ?? r.user_email.split("@")[0],
        action: r.action,
        actor: r.actor,
        createdAt: toIso(r.created_at),
      })),
      lastRecompute: toIso(lastRun.rows[0]?.at),
    },
    { headers: NO_STORE },
  );
}
