import { paginateQuery } from '@/lib/paginated-query';
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sql } from "drizzle-orm";
import { requireAdmin, bad, NO_STORE, toIso } from "@/lib/studio";
import { awardManually } from "@/lib/badge-engine";

export const dynamic = "force-dynamic";

/** GET ?badgeId=&q= — awards + audit history. */
export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if ("response" in auth) return auth.response;
  const url = new URL(req.url);
  const badgeId = url.searchParams.get("badgeId");
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase().slice(0, 80);
  const badgeFilter = badgeId && /^[0-9a-f-]{36}$/i.test(badgeId) ? sql`AND a.badge_id = ${badgeId}::uuid` : sql``;
  const qFilter = q ? sql`AND (lower(a.user_email) LIKE ${"%" + q + "%"} OR lower(coalesce(pr.name, '')) LIKE ${"%" + q + "%"})` : sql``;

  const list = await paginateQuery<{
    id: string;
    badge_id: string;
    badge_name: string;
    user_email: string;
    user_name: string | null;
    period_key: string;
    source: string;
    status: string;
    awarded_at: string;
    awarded_by: string | null;
    reason: string;
    rule_version: number;
    revoked_at: string | null;
    revoked_by: string | null;
    revoke_reason: string | null;
  }>(sql`
    SELECT a.id, a.badge_id, d.name AS badge_name, a.user_email, pr.name AS user_name, a.period_key, a.source, a.status,
      a.awarded_at, a.awarded_by, a.reason, a.rule_version, a.revoked_at, a.revoked_by, a.revoke_reason
    FROM badge_assignments a
    JOIN badge_definitions d ON d.id = a.badge_id
    LEFT JOIN profiles pr ON pr.email = a.user_email
    WHERE true ${badgeFilter} ${qFilter} ${url.searchParams.get('includeRevoked') === 'true' ? sql`` : sql`AND a.status <> 'revoked'`}
    ORDER BY a.awarded_at DESC,a.id
  `, req, 'assignments');

  const history = await paginateQuery<{
    id: string;
    badge_name: string;
    user_email: string;
    user_name: string | null;
    action: string;
    actor: string;
    reason: string;
    created_at: string;
  }>(sql`
    SELECT h.id, d.name AS badge_name, h.user_email, pr.name AS user_name, h.action, h.actor, h.reason, h.created_at
    FROM badge_assignment_history h
    JOIN badge_definitions d ON d.id = h.badge_id
    LEFT JOIN profiles pr ON pr.email = h.user_email
    WHERE true ${badgeId && /^[0-9a-f-]{36}$/i.test(badgeId) ? sql`AND h.badge_id = ${badgeId}::uuid` : sql``}
    ORDER BY h.created_at DESC,h.id
  `, req, 'history', 'historyPage');

  return NextResponse.json(
    {
      pagination: list.pagination,
      historyPagination: history.pagination,
      assignments: list.rows.map((r) => ({
        id: r.id,
        badgeId: r.badge_id,
        badgeName: r.badge_name,
        userEmail: r.user_email,
        userName: r.user_name ?? r.user_email.split("@")[0],
        periodKey: r.period_key,
        source: r.source,
        status: r.status,
        awardedAt: toIso(r.awarded_at),
        awardedBy: r.awarded_by,
        reason: r.reason,
        ruleVersion: Number(r.rule_version),
        revokedAt: toIso(r.revoked_at),
        revokedBy: r.revoked_by,
        revokeReason: r.revoke_reason,
      })),
      history: history.rows.map((r) => ({
        id: r.id,
        badgeName: r.badge_name,
        userEmail: r.user_email,
        userName: r.user_name ?? r.user_email.split("@")[0],
        action: r.action,
        actor: r.actor,
        reason: r.reason,
        createdAt: toIso(r.created_at),
      })),
    },
    { headers: NO_STORE },
  );
}

/** POST { badgeId, userEmail, reason } — manual award (justification required). */
export async function POST(req: Request) {
  const auth = await requireAdmin(req);
  if ("response" in auth) return auth.response;
  const b = (await req.json().catch(() => ({}))) as { badgeId?: string; userEmail?: string; reason?: string };
  const reason = (b.reason ?? "").trim().slice(0, 300);
  if (!b.badgeId || !b.userEmail) return bad(auth.lang, "app.api.studio.assignments.route.choose.a.badge.and.a.member");
  if (reason.length < 5) return bad(auth.lang, "app.api.studio.assignments.route.a.justification.5.characters.is.required");
  const exists = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM profiles WHERE email = ${b.userEmail}`);
  if ((exists.rows[0]?.n ?? 0) === 0) return bad(auth.lang, "app.api.studio.assignments.route.member.not.found", 404);
  try {
    const res = await awardManually({ badgeId: b.badgeId, userEmail: b.userEmail, actor: auth.user.email, reason, lang: auth.lang });
    if (!res.ok) return bad(auth.lang, "app.api.studio.assignments.route.this.member.already.has.this.badge", 409);
    return NextResponse.json({ ok: true, id: res.id }, { status: 201 });
  } catch {
    return bad(auth.lang, "studio.BadgeEditor.badge.not.found", 404);
  }
}
