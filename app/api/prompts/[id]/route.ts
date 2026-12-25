import { publicIdentityJson } from '@/lib/public-identity';
import { applyDisplayNames } from '@/lib/display-names';
import { and as _liveAnd } from 'drizzle-orm';
import { liveContent as _liveContent } from '@/lib/live-content';
import { promptAccessResponse } from '@/lib/prompt-access';
import { NextResponse } from "next/server";
import { requireVerifiedEmail } from '@/lib/auth/verification';
import { moveToTrash } from '@/lib/trash';
import { resolveChallenge } from "@/lib/challenges";
import { checkCategoryUsable } from "@/lib/category-access";
import { checkModelUsable } from "@/lib/ai-models";
import { db, getDatabasePool } from "@/lib/db";
import { activeWorkspace } from '@/lib/workspace-context';
import { PromptWriteError, promptWriteRevision, updatePromptAtomically } from '@/lib/prompt-write';
import { prompts, promptViews } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { extractVariables, sanitizeVariableOptions, sanitizeVariableTypes } from "@/lib/seed";
import { getCurrentUser, getRole, roleAtLeast, errText, getRequestLang, refreshBadges } from "@/lib/server-user";
import { getPromptById, toIso } from "@/lib/queries";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Params) {
  const { id } = await params;
  const accessDenied = await promptAccessResponse(req, id);
  if (accessDenied) return accessDenied;
  const user = await getCurrentUser(req);
  const prompt = await getPromptById(id, user?.email ?? null);
  if (!prompt) return publicIdentityJson(req, { error: errText(req, "prompts.id.copy.prompt.not.found") }, { status: 404 });

  // record a view (real usage signal)
  await db.insert(promptViews).values({ promptId: id, userEmail: user?.email ?? null });

  const versions = await db.execute<{ version_number: number; body: string; note: string; created_at: Date; author_email: string; author_name: string }>(sql`
    SELECT v.author_email, v.version_number, v.body, v.note, v.created_at, COALESCE(pr.name, v.author_email) AS author_name
    FROM (SELECT * FROM prompt_versions WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) v
    LEFT JOIN (SELECT * FROM prompts WHERE deleted_at IS NULL) p ON p.id = v.prompt_id
    LEFT JOIN (SELECT email, name FROM profiles) pr ON pr.email = v.author_email
    WHERE v.prompt_id = ${id}
    ORDER BY v.version_number DESC
  `);

  return publicIdentityJson(req,
    {
      prompt,
      versions: (await applyDisplayNames(versions.rows, 'author_email', 'author_name')).map((v) => ({
        versionNumber: v.version_number,
        body: v.body,
        note: v.note,
        createdAt: toIso(v.created_at),
        authorName: v.author_name,
        authorEmail: v.author_email,
      })),
    },
    { headers: { "cache-control": "no-store" } },
  );
}

interface PatchBody {
  revision?: string;
  accessTeamId?: string | null;
  title?: string;
  description?: string;
  body?: string;
  categoryId?: string | null;
  challengeId?: string | null;
  tags?: string[];
  aiModel?: string;
  difficulty?: string;
  visibility?: string;
  status?: string; // draft | published | archived
  versionNote?: string;
  variableTypes?: Record<string, string>;
  variableOptions?: Record<string, unknown>;
}

export async function PATCH(req: Request, { params }: Params) {
  const { id } = await params;
  const accessDenied = await promptAccessResponse(req, id);
  if (accessDenied) return accessDenied;
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, "ai.models.sign.in.required") }, { status: 401 });

  const raw = (await getDatabasePool().query('SELECT * FROM prompts WHERE id=$1 AND deleted_at IS NULL', [id])).rows[0];
  if (!raw) return NextResponse.json({ error: errText(req, "prompts.id.copy.prompt.not.found") }, { status: 404 });
  const existing = { authorEmail: raw.author_email, body: raw.body, variables: raw.variables, variableTypes: raw.variable_types, variableOptions: raw.variable_options, categoryId: raw.category_id, challengeId: raw.challenge_id, aiModel: raw.ai_model, status: raw.status };
  if (existing.authorEmail !== user.email && !roleAtLeast(await getRole(req), "Modérateur")) {
    return NextResponse.json({ error: errText(req, "prompts.id.only.the.author.or.a.moderator.can.edit") }, { status: 403 });
  }

  const b = (await req.json()) as PatchBody;
  if (typeof b.revision !== 'string' || !/^[a-f0-9]{64}$/.test(b.revision)) return NextResponse.json({ error: errText(req, 'prompts.edit.revisionRequired'), code: 'PROMPT_REVISION_REQUIRED' }, { status: 428 });
  const updates: Record<string, unknown> = { updatedAt: new Date() };

  if (b.title !== undefined) {
    const t = b.title.trim();
    if (!t) return NextResponse.json({ error: errText(req, "prompts.id.title.cannot.be.empty") }, { status: 400 });
    updates.title = t;
  }
  if (b.description !== undefined) updates.description = b.description.trim();
  if (b.body !== undefined) {
    const body = b.body.trim();
    if (!body) return NextResponse.json({ error: errText(req, "prompts.id.prompt.content.cannot.be.empty") }, { status: 400 });
    updates.body = body;
    updates.variables = extractVariables(body);
  }
  if (b.body !== undefined || b.variableTypes !== undefined || b.variableOptions !== undefined) {
    const vars = (updates.variables as string[] | undefined) ?? existing.variables ?? [];
    const varTypes = sanitizeVariableTypes(vars, b.variableTypes ?? existing.variableTypes);
    updates.variableTypes = varTypes;
    updates.variableOptions = sanitizeVariableOptions(varTypes, b.variableOptions ?? existing.variableOptions);
  }
  if (b.categoryId !== undefined) {
    if ((b.categoryId || null) !== (existing.categoryId ?? null)) {
      const catError = await checkCategoryUsable(b.categoryId, user.email, getRequestLang(req));
      if (catError) return NextResponse.json({ error: catError }, { status: 400 });
    }
    updates.categoryId = b.categoryId || null;
  }
  let challengeChanged = false;
  if (b.challengeId !== undefined || (b.categoryId !== undefined && existing.challengeId)) {
    const nextChallenge = b.challengeId !== undefined ? b.challengeId : existing.challengeId;
    const nextCategory = b.categoryId !== undefined ? b.categoryId || null : existing.categoryId;
    const resolved = await resolveChallenge(nextChallenge, nextCategory, getRequestLang(req), existing.challengeId);
    if ("error" in resolved) return NextResponse.json({ error: resolved.error }, { status: 400 });
    updates.challengeId = resolved.id;
    challengeChanged = resolved.id !== existing.challengeId;
  }
  if (b.tags !== undefined) updates.tags = (b.tags ?? []).slice(0, 8).map((x) => x.trim()).filter(Boolean);
  if (b.aiModel !== undefined) {
    if (b.aiModel !== existing.aiModel) {
      const modelError = await checkModelUsable(b.aiModel, user.email, getRequestLang(req));
      if (modelError) return NextResponse.json({ error: modelError }, { status: 400 });
    }
    updates.aiModel = b.aiModel;
  }
  if (b.difficulty !== undefined) updates.difficulty = b.difficulty;
  if (b.visibility !== undefined) updates.visibility = b.visibility === "private" ? "private" : "team";
  if (b.accessTeamId !== undefined) {
    if (!activeWorkspace()) return NextResponse.json({ error: errText(req, 'errors.forbidden') }, { status: 403 });
    updates.accessTeamId = b.accessTeamId || null;
  }

  let justPublished = false;
  if (b.status !== undefined) {
    const status = b.status;
    if (!["draft", "published", "archived"].includes(status)) {
      return NextResponse.json({ error: errText(req, "prompts.id.invalid.status") }, { status: 400 });
    }
    if (status === "published" && existing.status !== "published") { const unverified = await requireVerifiedEmail(req, user.email, "prompt.publish"); if (unverified) return unverified; }
    updates.status = status;
    if (status === "published" && existing.status !== "published") {
      updates.publishedAt = new Date();
      justPublished = true;
    }
  }

  let saved: { revision: string; versionCreated: boolean };
  try {
    saved = await updatePromptAtomically({ id, revision: b.revision, baseRevision: promptWriteRevision(raw), updates, authorEmail: user.email, note: b.versionNote?.trim() });
  } catch (error) {
    if (!(error instanceof PromptWriteError)) throw error;
    return NextResponse.json({ error: errText(req, error.reason === 'conflict' ? 'prompts.edit.conflict' : 'errors.notFound'), code: error.reason === 'conflict' ? 'PROMPT_EDIT_CONFLICT' : 'PROMPT_NOT_FOUND' }, { status: error.reason === 'conflict' ? 409 : 404 });
  }

  // a draft published through the editor can unlock First Prompt / Top Contributor
  if (justPublished || (challengeChanged && (updates.status ?? existing.status) === "published")) {
    await refreshBadges(existing.authorEmail, { lang: getRequestLang(req), promptId: id });
  }

  return NextResponse.json({ ok: true, justPublished, ...saved });
}

export async function DELETE(req: Request, { params }: Params) {
  const { id } = await params;
  const accessDenied = await promptAccessResponse(req, id);
  if (accessDenied) return accessDenied;
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, "ai.models.sign.in.required") }, { status: 401 });
  const [existing] = await db.select().from(prompts).where(_liveAnd(_liveContent('prompts'), eq(prompts.id, id))).limit(1);
  if (!existing) return NextResponse.json({ error: errText(req, "prompts.id.copy.prompt.not.found") }, { status: 404 });
  if (existing.authorEmail !== user.email && !roleAtLeast(await getRole(req), "Modérateur")) {
    return NextResponse.json({ error: errText(req, "prompts.id.only.the.author.or.a.moderator.can.delete") }, { status: 403 });
  }
  return NextResponse.json(await moveToTrash(req, id, 'prompt'));
}
