import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { badgeDefinitions, badgeDesigns, badgeRuleVersions, badgeAssignments } from "@/db/schema";
import { eq, desc, sql } from "drizzle-orm";
import { requireAdmin, parseBadgeInput, bad, NO_STORE, toIso } from "@/lib/studio";
import { loadStudioBadges, loadBadges, saveRuleSet, evaluateUsers } from "@/lib/badge-engine";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** GET — badge + version history. */
export async function GET(req: Request, { params }: Params) {
  const auth = await requireAdmin(req);
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const [badge] = await loadStudioBadges([id]);
  if (!badge) return bad(auth.lang, "Badge introuvable.", "Badge not found.", 404);
  const versions = await db
    .select()
    .from(badgeRuleVersions)
    .where(eq(badgeRuleVersions.badgeId, id))
    .orderBy(desc(badgeRuleVersions.createdAt))
    .limit(30);
  return NextResponse.json(
    {
      badge,
      versions: versions.map((v) => ({
        id: v.id,
        version: v.version,
        applyMode: v.applyMode,
        changedBy: v.changedBy,
        note: v.note,
        createdAt: toIso(v.createdAt),
        tree: v.tree,
      })),
    },
    { headers: NO_STORE },
  );
}

/**
 * PATCH — update a badge. When the rule changes, a new rule version is stored.
 * applyMode "future" (default) keeps existing awards; "recompute" re-evaluates
 * everyone now: newly eligible members get it, automatic awards that no longer
 * qualify are revoked. Manual awards are never touched.
 */
export async function PATCH(req: Request, { params }: Params) {
  const auth = await requireAdmin(req);
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const [current] = await loadBadges({ ids: [id] });
  if (!current) return bad(auth.lang, "Badge introuvable.", "Badge not found.", 404);

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const parsed = parseBadgeInput(body, auth.lang);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const input = parsed.input;
  const applyMode = body?.applyMode === "recompute" ? "recompute" : "future";
  const note = typeof body?.note === "string" ? body.note.trim().slice(0, 200) : "";

  const ruleChanged = JSON.stringify(stripIds(current.tree)) !== JSON.stringify(stripIds(input.tree));
  const designSnapshot = { ...input.design };
  const designChanged =
    JSON.stringify({ ...current.design, imageUrl: undefined }) !== JSON.stringify({ ...designSnapshot, imageUrl: undefined }) ||
    input.imageData !== undefined;
  const settingsChanged =
    !!current.repeatable !== input.repeatable ||
    current.repeatPeriod !== (input.repeatable ? input.repeatPeriod : "none") ||
    current.temporary !== input.temporary ||
    (current.startsAt?.getTime() ?? null) !== (input.startsAt?.getTime() ?? null) ||
    (current.endsAt?.getTime() ?? null) !== (input.endsAt?.getTime() ?? null);
  const version = ruleChanged ? current.ruleVersion + 1 : current.ruleVersion;

  await db
    .update(badgeDefinitions)
    .set({
      name: input.name,
      nameEn: input.nameEn,
      description: input.description,
      descriptionEn: input.descriptionEn,
      message: input.message,
      messageEn: input.messageEn,
      rarity: input.rarity,
      category: input.category,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      visibleOnProfile: input.visibleOnProfile,
      repeatable: input.repeatable,
      repeatPeriod: input.repeatPeriod,
      temporary: input.temporary,
      ruleVersion: version,
      updatedAt: new Date(),
    })
    .where(eq(badgeDefinitions.id, id));

  const designValues = {
    ...input.design,
    updatedAt: new Date(),
    ...(input.imageData !== undefined ? { imageData: input.imageData } : {}),
  };
  if (input.design.iconType !== "image") designValues.imageData = null;
  const [hasDesign] = await db.select({ id: badgeDesigns.id }).from(badgeDesigns).where(eq(badgeDesigns.badgeId, id)).limit(1);
  if (hasDesign) await db.update(badgeDesigns).set(designValues).where(eq(badgeDesigns.badgeId, id));
  else await db.insert(badgeDesigns).values({ badgeId: id, ...designValues });

  if (ruleChanged) await saveRuleSet(id, input.tree, version);
  if (ruleChanged || designChanged || settingsChanged) {
    await db.insert(badgeRuleVersions).values({
      badgeId: id,
      version,
      tree: input.tree,
      design: designSnapshot,
      applyMode: ruleChanged ? applyMode : "future",
      changedBy: auth.user.email,
      note: note || (ruleChanged ? "Règle modifiée" : designChanged ? "Design modifié" : "Paramètres modifiés"),
    });
  }

  let recompute: { awarded: number } | null = null;
  if (ruleChanged && applyMode === "recompute" && current.status === "active") {
    const res = await evaluateUsers(null, { trigger: "recompute", badgeIds: [id], revokeUnmet: true, lang: auth.lang });
    recompute = { awarded: Array.from(res.values()).reduce((s, k) => s + k.length, 0) };
  }

  const [badge] = await loadStudioBadges([id]);
  return NextResponse.json({ badge, ruleChanged, recompute });
}

/** DELETE — only drafts that were never awarded; otherwise archive them. */
export async function DELETE(req: Request, { params }: Params) {
  const auth = await requireAdmin(req);
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const [def] = await db.select().from(badgeDefinitions).where(eq(badgeDefinitions.id, id)).limit(1);
  if (!def) return bad(auth.lang, "Badge introuvable.", "Badge not found.", 404);
  const [awarded] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(badgeAssignments)
    .where(eq(badgeAssignments.badgeId, id));
  if (def.status !== "draft" || (awarded?.n ?? 0) > 0) {
    return bad(
      auth.lang,
      "Seul un brouillon jamais attribué peut être supprimé. Archivez ce badge pour le retirer du catalogue.",
      "Only a draft that was never awarded can be deleted. Archive this badge to remove it from the catalog.",
      409,
    );
  }
  await db.delete(badgeDefinitions).where(eq(badgeDefinitions.id, id));
  return NextResponse.json({ ok: true });
}

function stripIds(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(stripIds);
  if (node && typeof node === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node)) if (k !== "id") out[k] = stripIds(v);
    return out;
  }
  return node;
}
