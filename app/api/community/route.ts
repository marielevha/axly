import { paginateQuery } from '@/lib/paginated-query';
import { publicIdentityJson } from '@/lib/public-identity';
import { applyDisplayNames } from '@/lib/display-names';
import { db } from "@/lib/db";
import { sql } from "drizzle-orm";
import { ensureSeeded } from "@/lib/seed";
import { getTopPrompts, toIso } from "@/lib/queries";
import { getCurrentUser } from "@/lib/server-user";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  await ensureSeeded();
  const user = await getCurrentUser(req);

  const [members, activityRows] = await Promise.all([
    paginateQuery<{
      email: string;
      name: string;
      team: string;
      title: string;
      color: string;
      joined_at: Date;
      prompt_count: number;
      avg_rating: number;
      copies_received: number;
      reviews_received: number;
      badges: string[];
      top3_count: number;
    }>(sql`
      WITH ranked AS (
        SELECT p.id, p.author_email,
          CASE WHEN (SELECT count(*) FROM (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) r WHERE r.prompt_id = p.id) >= 3
            THEN ((SELECT count(*)::float FROM (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) r WHERE r.prompt_id = p.id)
                  / ((SELECT count(*) FROM (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) r WHERE r.prompt_id = p.id) + 5))
                 * (SELECT avg(rating) FROM (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) r WHERE r.prompt_id = p.id)
                 + (5.0 / ((SELECT count(*) FROM (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) r WHERE r.prompt_id = p.id) + 5))
                 * (SELECT avg(public_review.rating) FROM (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) public_review JOIN (SELECT * FROM prompts WHERE deleted_at IS NULL) public_prompt ON public_prompt.id=public_review.prompt_id WHERE public_prompt.status='published' AND public_prompt.visibility='team')
            ELSE NULL END AS sc
        FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p
        WHERE p.status = 'published' AND p.visibility = 'team'
      ),
      podium AS (
        SELECT id, author_email FROM ranked WHERE sc IS NOT NULL ORDER BY sc DESC LIMIT 3
      )
      SELECT pr.email, pr.name, pr.team, pr.title, pr.color, pr.created_at AS joined_at,
        (SELECT count(*)::int FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p WHERE p.author_email = pr.email AND p.status = 'published' AND p.visibility='team') AS prompt_count,
        COALESCE((SELECT avg(r.rating) FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p JOIN (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) r ON r.prompt_id = p.id WHERE p.author_email = pr.email AND p.status='published' AND p.visibility='team'), 0)::float AS avg_rating,
        (SELECT count(*)::int FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p JOIN (SELECT * FROM prompt_copies WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) c ON c.prompt_id = p.id WHERE p.author_email = pr.email AND p.status='published' AND p.visibility='team') AS copies_received,
        (SELECT count(*)::int FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p JOIN (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) r ON r.prompt_id = p.id WHERE p.author_email = pr.email AND p.status='published' AND p.visibility='team') AS reviews_received,
        COALESCE((SELECT json_agg(DISTINCT d.key) FROM badge_assignments ba JOIN badge_definitions d ON d.id = ba.badge_id WHERE ba.user_email = pr.email AND ba.status = 'active' AND d.status <> 'draft' AND d.visible_on_profile = true), '[]'::json) AS badges,
        (SELECT count(*)::int FROM podium pd WHERE pd.author_email = pr.email) AS top3_count
      FROM profiles pr
      ORDER BY prompt_count DESC, pr.name, pr.email
    `, req, 'members', 'membersPage'),
    paginateQuery<{ id: string; type: string; actor_name: string; actor_email: string; prompt_id: string | null; prompt_title: string; detail: string; created_at: Date }>(sql`
      SELECT id, type, actor_name, actor_email, prompt_id, prompt_title, detail, created_at
      FROM (SELECT * FROM activities WHERE (prompt_id IS NULL OR prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) AND (type<>'collection' OR collection_id IN (SELECT id FROM collections WHERE deleted_at IS NULL))) activities WHERE (prompt_id IN (SELECT id FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) prompts WHERE status='published' AND visibility='team') OR (prompt_id IS NULL AND (type IN ('badge','top3') OR (type='collection' AND detail='created a shared collection')))) ORDER BY created_at DESC,id
    `, req, 'activity'),
  ]);

  return publicIdentityJson(req,
    {
      membersPagination: members.pagination,
      pagination: activityRows.pagination,
      members: (await applyDisplayNames(members.rows, 'email', 'name')).map((m) => ({
        email: m.email,
        name: m.name,
        team: m.team,
        title: m.title,
        color: m.color,
        promptCount: m.prompt_count,
        avgRating: Math.round((m.avg_rating ?? 0) * 10) / 10,
        copiesReceived: m.copies_received,
        reviewsReceived: m.reviews_received,
        badges: m.badges ?? [],
        top3Count: m.top3_count,
        joinedAt: toIso(m.joined_at),
      })),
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
