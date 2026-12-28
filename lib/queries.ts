import { applyDisplayNames } from '@/lib/display-names';
import { promptWriteRevision } from '@/lib/prompt-write';
import { paginationFor } from '@/lib/pagination';
import { db } from "@/lib/db";
import { dateToIso } from '@/lib/dates';
import { activeWorkspace } from '@/lib/workspace-context';
import { sql } from "drizzle-orm";
import type { Prompt, PromptStatus, VariableType } from "@/lib/types";

// Bayesian ranking, per the Axly spec:
//   Score = (n / (n + m)) × R + (m / (n + m)) × C
//   n = distinct review count, R = prompt average, C = global average, m = 5.
// A prompt qualifies for ranking only if published, visible, not archived,
// not moderated and with at least 3 distinct reviews.
export const MIN_REVIEWS = 3;
export const PRIOR_WEIGHT = 5;
const rankingScope = () => !activeWorkspace() ? sql`` : activeWorkspace()!.rankingTeamId ? sql` AND eligible.access_team_id=${activeWorkspace()!.rankingTeamId}` : sql` AND eligible.access_team_id IS NULL`;

const promptSelect = (viewerEmail: string | null) => sql`
  p.id, p.title, p.description, p.body,
  p.category_id AS edit_category_id, p.ai_model AS edit_ai_model,
  ${activeWorkspace() ? sql`p.access_team_id` : sql`NULL`} AS access_team_id,
  CASE WHEN (c.status = 'approved' OR (c.proposed_by_email IS NOT NULL AND c.proposed_by_email = ${viewerEmail ?? ""})) THEN p.category_id END AS category_id,
  CASE WHEN (c.status = 'approved' OR (c.proposed_by_email IS NOT NULL AND c.proposed_by_email = ${viewerEmail ?? ""})) THEN c.name END AS category_name,
  CASE WHEN (c.status = 'approved' OR (c.proposed_by_email IS NOT NULL AND c.proposed_by_email = ${viewerEmail ?? ""})) THEN c.slug END AS category_slug,
  p.challenge_id, (SELECT ch.title FROM challenges ch WHERE ch.id = p.challenge_id) AS challenge_title,
  p.tags,
  CASE WHEN am.status = 'pending' AND am.proposed_by_email IS DISTINCT FROM ${viewerEmail ?? ""} THEN 'Any model' ELSE p.ai_model END AS ai_model,
  p.difficulty, p.variables, p.variable_types, p.variable_options, p.status, p.visibility,
  p.author_email, p.author_name, p.created_at, p.updated_at, p.published_at,
  COALESCE(r.n, 0)::int AS review_count,
  COALESCE(r.avg, 0)::float AS avg_rating,
  COALESCE(cp.n, 0)::int AS copy_count,
  CASE WHEN COALESCE(r.n, 0) >= ${MIN_REVIEWS}
       THEN (COALESCE(r.n, 0)::float / (COALESCE(r.n, 0) + ${PRIOR_WEIGHT})) * COALESCE(r.avg, 0)
            + (${PRIOR_WEIGHT}::float / (COALESCE(r.n, 0) + ${PRIOR_WEIGHT})) * g.c
       ELSE NULL END::float AS score,
  CASE WHEN ${viewerEmail ?? ""} <> '' AND EXISTS (
    SELECT 1 FROM (SELECT * FROM favorites WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) f WHERE f.prompt_id = p.id AND f.user_email = ${viewerEmail ?? ""}
  ) THEN true ELSE false END AS is_favorite,
  CASE WHEN ${viewerEmail ?? ""} <> '' THEN (
    SELECT rr.rating FROM (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) rr WHERE rr.prompt_id = p.id AND rr.user_email = ${viewerEmail ?? ""} LIMIT 1
  ) ELSE NULL END AS my_rating
  FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p
  LEFT JOIN categories c ON c.id = p.category_id
  LEFT JOIN ai_models am ON am.name = p.ai_model
  LEFT JOIN (SELECT prompt_id, count(*) AS n, avg(rating) AS avg FROM (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) reviews GROUP BY prompt_id) r ON r.prompt_id = p.id
  LEFT JOIN (SELECT prompt_id, count(*) AS n FROM (SELECT * FROM prompt_copies WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) prompt_copies GROUP BY prompt_id) cp ON cp.prompt_id = p.id
  CROSS JOIN (SELECT COALESCE(avg(rr.rating), 0)::float AS c FROM (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) rr JOIN (SELECT * FROM prompts WHERE deleted_at IS NULL) eligible ON eligible.id=rr.prompt_id WHERE eligible.status='published' AND eligible.visibility='team'${rankingScope()}) g
`;

interface PromptRow {
  [key: string]: unknown;
  id: string;
  title: string;
  description: string;
  body: string;
  category_id: string | null;
  category_name: string | null;
  category_slug: string | null;
  challenge_id: string | null;
  challenge_title: string | null;
  tags: string[];
  ai_model: string;
  difficulty: string;
  variables: string[];
  variable_types: Record<string, VariableType> | null;
  variable_options: Record<string, string[]> | null;
  status: PromptStatus;
  visibility: string;
  author_email: string;
  author_name: string;
  created_at: Date;
  updated_at: Date;
  published_at: Date | null;
  review_count: number;
  avg_rating: number;
  copy_count: number;
  score: number | null;
  is_favorite: boolean;
  my_rating: number | null;
}

/**
 * Drizzle's node-postgres driver returns timestamps from raw `db.execute()`
 * as strings, while typed `db.select()` returns Date objects. Normalize both.
 */
export function toIso(v: unknown): string {
  return dateToIso(v) ?? '';
}

function toPrompt(r: PromptRow): Prompt {
  return {
    revision: promptWriteRevision({ ...r, category_id: r.edit_category_id, ai_model: r.edit_ai_model }),
    organizationId: activeWorkspace()?.id ?? null,
    contentScope: activeWorkspace() ? 'organization' : r.visibility === 'private' ? 'personal_private' : 'community',
    accessTeamId: typeof r.access_team_id === 'string' ? r.access_team_id : null,
    id: r.id,
    title: r.title,
    description: r.description,
    body: r.body,
    categoryId: r.category_id ?? "",
    categoryName: r.category_name ?? "Sans catégorie",
    categorySlug: r.category_slug ?? "uncategorized",
    challengeId: r.challenge_id ?? null,
    challengeTitle: r.challenge_title ?? null,
    tags: r.tags ?? [],
    aiModel: r.ai_model,
    difficulty: r.difficulty,
    variables: r.variables ?? [],
    variableTypes: r.variable_types ?? {},
    variableOptions: r.variable_options ?? {},
    status: r.status,
    visibility: r.visibility === "private" ? "private" : "team",
    authorEmail: r.author_email,
    authorName: r.author_name,
    createdAt: toIso(r.created_at),
    updatedAt: toIso(r.updated_at),
    publishedAt: r.published_at ? toIso(r.published_at) : null,
    avgRating: Math.round((r.avg_rating ?? 0) * 10) / 10,
    reviewCount: r.review_count ?? 0,
    copyCount: r.copy_count ?? 0,
    score: r.score !== null ? Math.round(r.score * 100) / 100 : null,
    isFavorite: Boolean(r.is_favorite),
    myRating: r.my_rating ?? null,
  };
}

export async function getGlobalAvgRating(): Promise<number> {
  const res = await db.execute<{ c: number }>(
    sql`SELECT COALESCE(avg(rr.rating), 0)::float AS c FROM (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) rr JOIN (SELECT * FROM prompts WHERE deleted_at IS NULL) eligible ON eligible.id=rr.prompt_id WHERE eligible.status='published' AND eligible.visibility='team'${rankingScope()}`,
  );
  return res.rows[0]?.c ?? 0;
}

export interface ListOptions {
  search?: string;
  categorySlug?: string;
  authorEmail?: string;
  aiModel?: string;
  sort?: "popular" | "newest" | "rating" | "copies" | "score";
  status?: PromptStatus;
  mine?: boolean; // authored by viewer
  favoritedBy?: string; // only favorites of this user
  limit?: number;
  offset?: number;
  viewerEmail: string | null;
}

function promptListConditions(opts: ListOptions) {
  const conditions = opts.mine ? [] : [sql`p.status <> 'archived'`];
  // Visibility: team prompts visible to everyone, private prompts only to their author.
  if (opts.mine || opts.authorEmail) {
    // authored list: allow drafts
    conditions.push(sql`p.author_email = ${opts.authorEmail ?? opts.viewerEmail}`);
    if (opts.authorEmail !== opts.viewerEmail) conditions.push(sql`p.status='published' AND p.visibility='team'`);
    if (opts.status) conditions.push(sql`p.status = ${opts.status}`);
  } else {
    conditions.push(sql`p.status = 'published'`);
    conditions.push(sql`(p.visibility = 'team' OR p.author_email = ${opts.viewerEmail ?? ""})`);
  }
  if (opts.search) {
    const like = `%${opts.search.toLowerCase()}%`;
    conditions.push(
      sql`(lower(p.title) LIKE ${like} OR lower(p.description) LIKE ${like} OR lower(p.body) LIKE ${like}
           OR lower(p.tags::text) LIKE ${like} OR lower(p.author_name) LIKE ${like})`,
    );
  }
  if (opts.categorySlug) conditions.push(sql`c.slug = ${opts.categorySlug} AND (c.status = 'approved' OR c.proposed_by_email = ${opts.viewerEmail ?? ""})`);
  if (opts.aiModel) conditions.push(sql`p.ai_model = ${opts.aiModel} AND (am.status IS NULL OR am.status = 'approved' OR am.proposed_by_email = ${opts.viewerEmail ?? ""})`);
  if (opts.favoritedBy) {
    conditions.push(
      sql`EXISTS (SELECT 1 FROM (SELECT * FROM favorites WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) f2 WHERE f2.prompt_id = p.id AND f2.user_email = ${opts.favoritedBy})`,
    );
  }

  return sql.join(conditions, sql` AND `);
}

export async function listPromptsPage(opts: ListOptions, page: number, pageSize: number) {
  const count = await db.execute<{ total: number }>(sql`
    SELECT count(*)::int AS total FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p
    LEFT JOIN categories c ON c.id=p.category_id
    LEFT JOIN ai_models am ON am.name=p.ai_model
    WHERE ${promptListConditions(opts)}
  `);
  const pagination = paginationFor(count.rows[0]?.total ?? 0, page, pageSize);
  const prompts = await listPrompts({ ...opts, limit: pageSize, offset: (pagination.page - 1) * pageSize });
  return { prompts, pagination };
}

export async function listPrompts(opts: ListOptions): Promise<Prompt[]> {
  // Note: ORDER BY runs on the outer subquery alias `q`, so it can only
  // reference output columns of the subquery (created_at, copy_count, ...),
  // never the inner alias `p`.
  const orderBy = (() => {
    switch (opts.sort) {
      case "newest":
        return sql`q.created_at DESC`;
      case "rating":
        return sql`q.avg_rating DESC, q.review_count DESC`;
      case "copies":
        return sql`q.copy_count DESC, q.avg_rating DESC`;
      case "score":
        return sql`q.score DESC NULLS LAST, q.avg_rating DESC`;
      default: // popular
        return sql`q.copy_count DESC, q.review_count DESC, q.created_at DESC`;
    }
  })();

  const res = await db.execute<PromptRow>(sql`
    SELECT * FROM (
      SELECT ${promptSelect(opts.viewerEmail)}
      WHERE ${promptListConditions(opts)}
    ) q
    ORDER BY ${orderBy}, q.id ASC
    LIMIT ${opts.limit ?? 200}
    OFFSET ${opts.offset ?? 0}
  `);
  return (await applyDisplayNames(res.rows, 'author_email', 'author_name')).map(toPrompt);
}

/** One random published & visible prompt — for the Prompt Roulette. */
export async function getRandomPrompt(viewerEmail: string | null): Promise<Prompt | null> {
  const res = await db.execute<PromptRow>(sql`
    SELECT ${promptSelect(viewerEmail)}
    WHERE p.status = 'published' AND (p.visibility = 'team' OR p.author_email = ${viewerEmail ?? ""})
    ORDER BY random()
    LIMIT 1
  `);
  const [row] = await applyDisplayNames(res.rows, 'author_email', 'author_name');
  return row ? toPrompt(row) : null;
}

export async function getPromptById(id: string, viewerEmail: string | null): Promise<Prompt | null> {
  const res = await db.execute<PromptRow>(sql`
    SELECT ${promptSelect(viewerEmail)}
    WHERE p.id = ${id}
      AND (p.status <> 'draft' OR p.author_email = ${viewerEmail ?? ""})
      AND (p.status <> 'archived' OR p.author_email = ${viewerEmail ?? ""})
      AND (p.visibility='team' OR p.author_email=${viewerEmail ?? ""})
  `);
  const [row] = await applyDisplayNames(res.rows, 'author_email', 'author_name');
  return row ? toPrompt(row) : null;
}

export type TopScope = "all" | "month" | "copies";

export async function getTopPrompts(
  scope: TopScope,
  categorySlug: string | null,
  viewerEmail: string | null,
  limit = 10,
): Promise<Prompt[]> {
  const conditions = [
    sql`p.status = 'published'`,
    sql`p.visibility = 'team'`,
    sql`COALESCE(r.n, 0) >= ${MIN_REVIEWS}`,
  ];
  if (scope === "month") {
    conditions.push(sql`p.published_at > now() - interval '30 days'`);
  }
  if (activeWorkspace()) conditions.push(activeWorkspace()!.rankingTeamId ? sql`p.access_team_id=${activeWorkspace()!.rankingTeamId}` : sql`p.access_team_id IS NULL`);
  if (categorySlug) conditions.push(sql`c.slug = ${categorySlug} AND (c.status = 'approved' OR c.proposed_by_email = ${viewerEmail ?? ""})`);

  // The copies scope ranks by copy count instead of the bayesian score.
  // ORDER BY runs on the outer alias `q` (subquery output columns only).
  const orderBy =
    scope === "copies"
      ? sql`q.copy_count DESC, q.score DESC NULLS LAST`
      : sql`q.score DESC, q.copy_count DESC`;

  const res = await db.execute<PromptRow>(sql`
    SELECT * FROM (
      SELECT ${promptSelect(viewerEmail)}
      WHERE ${sql.join(conditions, sql` AND `)}
    ) q
    ORDER BY ${orderBy}
    LIMIT ${limit}
  `);
  return (await applyDisplayNames(res.rows, 'author_email', 'author_name')).map(toPrompt);
}

export async function getKpis(): Promise<{
  totalPrompts: number;
  activeContributors: number;
  totalCopies: number;
  avgRating: number;
  communityReviews: number;
  newThisMonth: number;
}> {
  const res = await db.execute<{
    total_prompts: number;
    contributors: number;
    copies: number;
    avg_rating: number;
    reviews: number;
    new_month: number;
  }>(sql`
    SELECT
      (SELECT count(*) FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) prompts WHERE status = 'published' AND visibility = 'team')::int AS total_prompts,
      (SELECT count(DISTINCT author_email) FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) prompts WHERE status = 'published' AND visibility='team')::int AS contributors,
      (SELECT count(*) FROM (SELECT * FROM prompt_copies WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) pc JOIN (SELECT * FROM prompts WHERE deleted_at IS NULL) eligible ON eligible.id=pc.prompt_id WHERE eligible.status='published' AND eligible.visibility='team')::int AS copies,
      (SELECT COALESCE(avg(rr.rating), 0) FROM (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) rr JOIN (SELECT * FROM prompts WHERE deleted_at IS NULL) eligible ON eligible.id=rr.prompt_id WHERE eligible.status='published' AND eligible.visibility='team')::float AS avg_rating,
      (SELECT count(*) FROM (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) rr JOIN (SELECT * FROM prompts WHERE deleted_at IS NULL) eligible ON eligible.id=rr.prompt_id WHERE eligible.status='published' AND eligible.visibility='team')::int AS reviews,
      (SELECT count(*) FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) prompts WHERE status = 'published' AND visibility='team' AND created_at > now() - interval '30 days')::int AS new_month
  `);
  const r = res.rows[0];
  return {
    totalPrompts: r?.total_prompts ?? 0,
    activeContributors: r?.contributors ?? 0,
    totalCopies: r?.copies ?? 0,
    avgRating: Math.round((r?.avg_rating ?? 0) * 10) / 10,
    communityReviews: r?.reviews ?? 0,
    newThisMonth: r?.new_month ?? 0,
  };
}

export async function getCategoriesWithCounts(): Promise<
  { id: string; name: string; slug: string; description: string; icon: string; promptCount: number }[]
> {
  const res = await db.execute<{
    id: string;
    name: string;
    slug: string;
    description: string;
    icon: string;
    prompt_count: number;
  }>(sql`
    SELECT c.id, c.name, c.slug, c.description, c.icon,
      (SELECT count(*) FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p WHERE p.category_id = c.id AND p.status = 'published' AND p.visibility = 'team')::int AS prompt_count
    FROM categories c WHERE c.status = 'approved' ORDER BY c.name
  `);
  return res.rows.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    description: r.description,
    icon: r.icon,
    promptCount: r.prompt_count,
  }));
}

/** Rating distribution [1..5] for a prompt */
export async function getRatingDistribution(promptId: string): Promise<number[]> {
  const res = await db.execute<{ rating: number; n: number }>(sql`
    SELECT rating, count(*)::int AS n FROM (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) reviews WHERE prompt_id = ${promptId} GROUP BY rating
  `);
  const dist = [0, 0, 0, 0, 0];
  for (const r of res.rows) if (r.rating >= 1 && r.rating <= 5) dist[r.rating - 1] = r.n;
  return dist;
}
