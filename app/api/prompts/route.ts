import { pageSizeFor } from '@/lib/pagination-config';
import { publicIdentityJson } from '@/lib/public-identity';
import { createPromptAtomically } from '@/lib/prompt-write';
import { NextResponse } from "next/server";
import { requireVerifiedEmail } from '@/lib/auth/verification';
import { ensureSeeded } from "@/lib/seed";
import { extractVariables, sanitizeVariableOptions, sanitizeVariableTypes } from "@/lib/seed";
import { getCurrentUser, refreshBadges, getRequestLang, errText } from "@/lib/server-user";
import { listPrompts, listPromptsPage, type ListOptions } from "@/lib/queries";
import { positiveInteger } from '@/lib/pagination';
import { resolveChallenge } from "@/lib/challenges";
import { checkCategoryUsable } from "@/lib/category-access";
import { checkModelUsable } from "@/lib/ai-models";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  await ensureSeeded();
  const user = await getCurrentUser(req);
  const url = new URL(req.url);
  const scope = url.searchParams.get("scope") ?? "explore";

  if (url.searchParams.has('page') && (scope === 'mine' || scope === 'favorites')) {
    const status = url.searchParams.get('status');
    const options: ListOptions = scope === 'mine'
      ? { mine: true, authorEmail: user?.email, viewerEmail: user?.email ?? null, sort: 'newest', ...(['published','draft','archived'].includes(status ?? '') ? { status: status as ListOptions['status'] } : {}) }
      : { favoritedBy: user?.email, viewerEmail: user?.email ?? null, sort: 'newest' };
    if (!user) return publicIdentityJson(req, { prompts: [], pagination: { page: 1, pageSize: pageSizeFor(scope), total: 0, totalPages: 1 } }, { headers: { 'cache-control': 'no-store' } });
    const result = await listPromptsPage(options, positiveInteger(url.searchParams.get('page'), 1), pageSizeFor(scope));
    let counts: Record<string, number> | undefined;
    if (scope === 'mine') {
      const { db } = await import('@/lib/db'); const { sql } = await import('drizzle-orm');
      const rows = await db.execute<{ status: string; total: number }>(sql`SELECT status,count(*)::int AS total FROM prompts WHERE deleted_at IS NULL AND author_email=${user.email} GROUP BY status`);
      counts = Object.fromEntries(rows.rows.map(r => [r.status, Number(r.total)]));
    }
    return publicIdentityJson(req, { ...result, counts }, { headers: { 'cache-control': 'no-store' } });
  }
  let list;
  if (scope === "mine") {
    if (!user) return publicIdentityJson(req, { prompts: [] }, { headers: { "cache-control": "no-store" } });
    list = await listPrompts({
      authorEmail: user.email,
      viewerEmail: user.email,
      sort: (url.searchParams.get("sort") as "newest") ?? "newest",
    });
  } else if (scope === "favorites") {
    if (!user) return publicIdentityJson(req, { prompts: [] }, { headers: { "cache-control": "no-store" } });
    list = await listPrompts({ favoritedBy: user.email, viewerEmail: user.email, sort: "newest" });
  } else {
    const options: ListOptions = {
      search: url.searchParams.get("search") ?? undefined,
      categorySlug: url.searchParams.get("category") ?? undefined,
      aiModel: url.searchParams.get("model") ?? undefined,
      authorEmail: url.searchParams.get("author") ?? undefined,
      sort: (url.searchParams.get("sort") as "popular") ?? "popular",
      viewerEmail: user?.email ?? null,
    };
    if (url.searchParams.has('page')) {
      const result = await listPromptsPage(options, positiveInteger(url.searchParams.get('page'), 1), pageSizeFor('explore'));
      return publicIdentityJson(req, result, { headers: { 'cache-control': 'no-store' } });
    }
    list = await listPrompts(options);
  }
  return publicIdentityJson(req, { prompts: list }, { headers: { "cache-control": "no-store" } });
}

interface CreateBody {
  title?: string;
  description?: string;
  body?: string;
  categoryId?: string;
  tags?: string[];
  aiModel?: string;
  difficulty?: string;
  visibility?: string;
  status?: string;
  variableTypes?: Record<string, string>;
  variableOptions?: Record<string, unknown>;
  challengeId?: string | null;
}

export async function POST(req: Request) {
  await ensureSeeded();
  const user = await getCurrentUser(req);
  if (!user) {
    return NextResponse.json({ error: errText(req, "prompts.sign.in.to.publish.prompts") }, { status: 401 });
  }
  const b = (await req.json()) as CreateBody;
  const title = (b.title ?? "").trim();
  const body = (b.body ?? "").trim();
  const varTypes = sanitizeVariableTypes(extractVariables(body), b.variableTypes);
  if (!title || !body) {
    return NextResponse.json({ error: errText(req, "prompts.title.and.prompt.content.are.required") }, { status: 400 });
  }
  if (title.length > 120) {
    return NextResponse.json({ error: errText(req, "prompts.title.must.be.120.characters.or.less") }, { status: 400 });
  }
  const status = b.status === "published" ? "published" : "draft";
  if (status === "published") { const unverified = await requireVerifiedEmail(req, user.email, "prompt.publish"); if (unverified) return unverified; }
  const catError = await checkCategoryUsable(b.categoryId, user.email, getRequestLang(req));
  if (catError) return NextResponse.json({ error: catError }, { status: 400 });
  const modelError = await checkModelUsable(b.aiModel, user.email, getRequestLang(req));
  if (modelError) return NextResponse.json({ error: modelError }, { status: 400 });
  const challenge = await resolveChallenge(b.challengeId, b.categoryId || null, getRequestLang(req));
  if ("error" in challenge) return NextResponse.json({ error: challenge.error }, { status: 400 });
  const visibility = b.visibility === "private" ? "private" : "team";

  const row = await createPromptAtomically({
      title,
      description: (b.description ?? "").trim(),
      body,
      categoryId: b.categoryId || null,
      challengeId: challenge.id,
      tags: (b.tags ?? []).slice(0, 8).map((t) => t.trim()).filter(Boolean),
      aiModel: b.aiModel ?? "Any model",
      difficulty: b.difficulty ?? "Intermediate",
      variables: extractVariables(body),
      variableTypes: varTypes,
      variableOptions: sanitizeVariableOptions(varTypes, b.variableOptions),
      status,
      visibility,
      authorEmail: user.email,
      authorName: user.name,
      publishedAt: status === "published" ? new Date() : null,
    }, user.email);

  let firstPrompt = false;
  if (status === "published") {
    // awards badges + sends the in-app notification and email for each new one
    const newlyEarned = await refreshBadges(user.email, { lang: getRequestLang(req), promptId: row.id });
    firstPrompt = newlyEarned.includes("first_prompt");
  }

  return NextResponse.json({ id: row.id, firstPrompt }, { status: 201 });
}
