import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { badgeDefinitions, badgeDesigns, badgeRuleVersions } from "@/db/schema";
import { eq } from "drizzle-orm";
import { requireAdmin, bad, slugify } from "@/lib/studio";
import { loadStudioBadges, saveRuleSet } from "@/lib/badge-engine";
import { newNodeId, type RuleNode } from "@/lib/badge-rules";

export const dynamic = "force-dynamic";

function freshIds(node: RuleNode): RuleNode {
  if (node.type === "condition") return { ...node, id: newNodeId() };
  return { ...node, id: newNodeId(), children: node.children.map(freshIds) };
}

/** POST — copy a badge (design + rule) into a new draft. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(req);
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const [src] = await db.select().from(badgeDefinitions).where(eq(badgeDefinitions.id, id)).limit(1);
  const [srcBadge] = await loadStudioBadges([id]);
  if (!src || !srcBadge) return bad(auth.lang, "Badge introuvable.", "Badge not found.", 404);
  const [srcDesign] = await db.select().from(badgeDesigns).where(eq(badgeDesigns.badgeId, id)).limit(1);

  const base = slugify(`${src.key}_copie`);
  let key = base;
  for (let i = 2; i < 50; i++) {
    const [exists] = await db.select({ id: badgeDefinitions.id }).from(badgeDefinitions).where(eq(badgeDefinitions.key, key)).limit(1);
    if (!exists) break;
    key = `${base}_${i}`;
  }
  const [def] = await db
    .insert(badgeDefinitions)
    .values({
      key,
      name: `${src.name} (copie)`.slice(0, 60),
      nameEn: src.nameEn ? `${src.nameEn} (copy)`.slice(0, 60) : "",
      description: src.description,
      descriptionEn: src.descriptionEn,
      message: src.message,
      messageEn: src.messageEn,
      rarity: src.rarity,
      category: src.category,
      status: "draft",
      startsAt: src.startsAt,
      endsAt: src.endsAt,
      visibleOnProfile: src.visibleOnProfile,
      repeatable: src.repeatable,
      repeatPeriod: src.repeatPeriod,
      temporary: src.temporary,
      ruleVersion: 1,
      createdBy: auth.user.email,
    })
    .returning({ id: badgeDefinitions.id });
  if (srcDesign) {
    const { id: _ignored, badgeId: _b, updatedAt: _u, ...design } = srcDesign;
    void _ignored;
    void _b;
    void _u;
    await db.insert(badgeDesigns).values({ ...design, badgeId: def.id });
  }
  const tree = freshIds(srcBadge.tree) as typeof srcBadge.tree;
  await saveRuleSet(def.id, tree, 1);
  await db.insert(badgeRuleVersions).values({
    badgeId: def.id,
    version: 1,
    tree,
    design: srcBadge.design,
    applyMode: "future",
    changedBy: auth.user.email,
    note: `Copie de « ${src.name} »`,
  });
  const [badge] = await loadStudioBadges([def.id]);
  return NextResponse.json({ badge }, { status: 201 });
}
