import { and as _liveAnd } from 'drizzle-orm';
import { liveContent as _liveContent } from '@/lib/live-content';
import { NextResponse } from "next/server";
import { isEmailVerified } from '@/lib/auth/verification';
import { after } from '@/lib/scoped-after';
import { db } from "@/lib/db";
import { profiles, prompts, favorites } from "@/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { ensureSeeded } from "@/lib/seed";
import { getMemberBadgeKeys, maybeRunPeriodicEvaluation } from "@/lib/badge-engine";
import { getCurrentUser, ensureProfile, refreshBadges, countUnreadNotifications, getRole, getRequestLang } from "@/lib/server-user";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  await ensureSeeded();
  const user = await getCurrentUser(req);
  if (!user) {
    return NextResponse.json({ authenticated: false, email: null, name: null, role: null }, { headers: { "cache-control": "no-store" } });
  }
  const profile = await ensureProfile(user);

  // keep badges fresh (cheap, indexes)
  await refreshBadges(user.email, { lang: getRequestLang(req), trigger: "app_open" });

  const [mine] = await db
    .select({
      total: sql<number>`count(*)::int`,
      published: sql<number>`count(*) FILTER (WHERE status = 'published')::int`,
      drafts: sql<number>`count(*) FILTER (WHERE status = 'draft')::int`,
    })
    .from(prompts)
    .where(_liveAnd(_liveContent('prompts'), eq(prompts.authorEmail, user.email)));

  const avgRes = await db.execute<{ avg: number }>(
    sql`SELECT COALESCE(avg(r.rating), 0)::float AS avg
        FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p JOIN (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) r ON r.prompt_id = p.id
        WHERE p.author_email = ${user.email}`,
  );
  const avgRow = avgRes.rows[0];

  const [favCount] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(favorites)
    .where(_liveAnd(_liveContent('favorites'), eq(favorites.userEmail, user.email)));

  const badgeKeys = await getMemberBadgeKeys(user.email);
  // periodic recompute of every badge (at most every 6 hours), after the response
  after(() => maybeRunPeriodicEvaluation());
  const unread = await countUnreadNotifications(user.email);
  const role = await getRole(req);
  let pendingCategories = 0;
  let pendingModels = 0;
  if (role === "Administrateur" || role === "Modérateur") {
    const pc = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM categories WHERE status = 'pending'`);
    pendingCategories = pc.rows[0]?.n ?? 0;
    const pm = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM ai_models WHERE status = 'pending'`);
    pendingModels = pm.rows[0]?.n ?? 0;
  }

  return NextResponse.json(
    {
      authenticated: true,
      email: user.email,
      name: user.name,
      role,
      pendingCategories,
      pendingModels,
      profile: { nickname: profile.nickname, hideIdentity: profile.hideIdentity, team: profile.team, title: profile.title, color: profile.color },
      stats: {
        prompts: mine?.total ?? 0,
        published: mine?.published ?? 0,
        drafts: mine?.drafts ?? 0,
        favorites: favCount?.n ?? 0,
        avgRatingReceived: Math.round((avgRow?.avg ?? 0) * 10) / 10,
      },
      badges: badgeKeys,
      unreadNotifications: unread,
      // False only when the member must confirm their address before public actions.
      emailVerified: await isEmailVerified(user.email),
    },
    { headers: { "cache-control": "no-store" } },
  );
}
