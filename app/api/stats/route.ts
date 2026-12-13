import { publicIdentityJson } from '@/lib/public-identity';
import { applyDisplayNames } from '@/lib/display-names';
import { ensureSeeded } from "@/lib/seed";
import { getKpis, getTopPrompts, listPrompts, getCategoriesWithCounts, toIso } from "@/lib/queries";
import { getCurrentUser } from "@/lib/server-user";
import type { Prompt } from "@/lib/types";
import { db } from "@/lib/db";
import { sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

/**
 * Prompt of the day — deterministic pick, shared by the whole team so
 * everyone talks about the same prompt at the coffee machine.
 * Same date → same prompt for every viewer.
 */
function pickPromptOfDay(pool: Prompt[]): Prompt | null {
  const published = pool.filter((p) => p.status === "published" && p.visibility === "team");
  if (published.length === 0) return null;
  const dayKey = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
  let h = 7;
  for (let i = 0; i < dayKey.length; i++) {
    h = (h * 31 + dayKey.charCodeAt(i)) % 100003;
  }
  return published[h % published.length];
}

export async function GET(req: Request) {
  await ensureSeeded();
  const user = await getCurrentUser(req);
  const viewer = user?.email ?? null;

  const [kpis, top3, trending, recent, categories, activityRows] = await Promise.all([
    getKpis(),
    getTopPrompts("all", null, viewer, 3),
    // Trending: most copies in the last 7 days
    (async () => {
      const rows = await db.execute<{ id: string }>(sql`
        SELECT p.id FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p
        WHERE p.status = 'published' AND (p.visibility = 'team' OR p.author_email = ${viewer ?? ""})
        ORDER BY (SELECT count(*) FROM (SELECT * FROM prompt_copies WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) c WHERE c.prompt_id = p.id AND c.created_at > now() - interval '7 days') DESC,
                 (SELECT count(*) FROM (SELECT * FROM prompt_copies WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) c WHERE c.prompt_id = p.id) DESC
        LIMIT 4
      `);
      const ids = rows.rows.map((r) => r.id);
      if (ids.length === 0) return [];
      const all = await listPrompts({ viewerEmail: viewer, limit: 200 });
      return ids.map((id) => all.find((p) => p.id === id)).filter(Boolean) as typeof all;
    })(),
    listPrompts({ viewerEmail: viewer, sort: "newest", limit: 4 }),
    getCategoriesWithCounts(),
    db.execute<{ id: string; type: string; actor_name: string; actor_email: string; prompt_id: string | null; prompt_title: string; detail: string; created_at: Date }>(sql`
      SELECT id, type, actor_name, actor_email, prompt_id, prompt_title, detail, created_at
      FROM (SELECT * FROM activities WHERE (prompt_id IS NULL OR prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) AND (type<>'collection' OR collection_id IN (SELECT id FROM collections WHERE deleted_at IS NULL))) activities WHERE (prompt_id IN (SELECT id FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) prompts WHERE status='published' AND visibility='team') OR (prompt_id IS NULL AND (type IN ('badge','top3') OR (type='collection' AND detail='created a shared collection')))) ORDER BY created_at DESC LIMIT 8
    `),
  ]);

  // Recommended: prompts from categories the user interacts with (copies/reviews),
  // that they haven't copied yet; fallback to top rated.
  let recommended = await (async () => {
    if (!user) return [];
    const rows = await db.execute<{ id: string }>(sql`
      WITH my_signals AS (
        SELECT p.category_id AS cid FROM (SELECT * FROM prompt_copies WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) c JOIN (SELECT * FROM prompts WHERE deleted_at IS NULL) p ON p.id = c.prompt_id WHERE c.user_email = ${user.email}
        UNION ALL
        SELECT p.category_id AS cid FROM (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) r JOIN (SELECT * FROM prompts WHERE deleted_at IS NULL) p ON p.id = r.prompt_id WHERE r.user_email = ${user.email}
        UNION ALL
        SELECT p.category_id AS cid FROM (SELECT * FROM favorites WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) f JOIN (SELECT * FROM prompts WHERE deleted_at IS NULL) p ON p.id = f.prompt_id WHERE f.user_email = ${user.email}
      )
      SELECT p.id FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p
      WHERE p.status = 'published' AND p.visibility = 'team'
        AND p.author_email <> ${user.email}
        AND p.category_id IN (SELECT cid FROM my_signals WHERE cid IS NOT NULL)
        AND NOT EXISTS (SELECT 1 FROM (SELECT * FROM prompt_copies WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) c WHERE c.prompt_id = p.id AND c.user_email = ${user.email})
      ORDER BY (SELECT avg(rating) FROM (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) r WHERE r.prompt_id = p.id) DESC NULLS LAST
      LIMIT 4
    `);
    if (rows.rows.length === 0) return [];
    const all = await listPrompts({ viewerEmail: viewer, limit: 200 });
    return rows.rows.map((r) => all.find((p) => p.id === r.id)).filter(Boolean) as typeof all;
  })();

  if (recommended.length === 0) {
    const top = await listPrompts({ viewerEmail: viewer, sort: "rating", limit: 4 });
    recommended = top.filter((p) => !user || p.authorEmail !== user.email).slice(0, 4);
  }

  // Prompt of the day — deterministic on the published team pool.
  const pool = await listPrompts({ viewerEmail: viewer, sort: "popular", limit: 200 });
  const promptOfDay = pickPromptOfDay(pool);

  return publicIdentityJson(req,
    {
      kpis,
      top3: top3.map((p, i) => ({ rank: i + 1, prompt: p })),
      trending,
      recent,
      recommended,
      categories,
      promptOfDay,
      activity: (await applyDisplayNames(activityRows.rows, 'actor_email', 'actor_name')).map((a) => ({
        id: a.id,
        type: a.type,
        actorName: a.actor_name,
        actorEmail: a.actor_email,
        promptId: a.prompt_id,
        promptTitle: a.prompt_title,
        detail: a.detail,
        createdAt: toIso(a.created_at),
      })),
    },
    { headers: { "cache-control": "no-store" } },
  );
}
