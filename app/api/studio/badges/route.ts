import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { badgeDefinitions, badgeDesigns, badgeRuleVersions } from "@/db/schema";
import { eq } from "drizzle-orm";
import { ensureSeeded } from "@/lib/seed";
import { requireAdmin, parseBadgeInput, slugify, NO_STORE } from "@/lib/studio";
import { loadStudioBadges, saveRuleSet } from "@/lib/badge-engine";

export const dynamic = "force-dynamic";

/** GET /api/studio/badges — every badge (all statuses) with award stats. */
export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if ("response" in auth) return auth.response;
  await ensureSeeded();
  return NextResponse.json({ badges: await loadStudioBadges() }, { headers: NO_STORE });
}

/** POST /api/studio/badges — create a badge (always starts as a draft). */
export async function POST(req: Request) {
  const auth = await requireAdmin(req);
  if ("response" in auth) return auth.response;
  const parsed = parseBadgeInput(await req.json().catch(() => null), auth.lang);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const input = parsed.input;

  const base = slugify(input.name);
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
      name: input.name,
      nameEn: input.nameEn,
      description: input.description,
      descriptionEn: input.descriptionEn,
      message: input.message,
      messageEn: input.messageEn,
      rarity: input.rarity,
      category: input.category,
      status: "draft",
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      visibleOnProfile: input.visibleOnProfile,
      repeatable: input.repeatable,
      repeatPeriod: input.repeatPeriod,
      temporary: input.temporary,
      ruleVersion: 1,
      createdBy: auth.user.email,
    })
    .returning({ id: badgeDefinitions.id });

  await db.insert(badgeDesigns).values({ badgeId: def.id, ...input.design, imageData: input.imageData ?? null });
  await saveRuleSet(def.id, input.tree, 1);
  await db.insert(badgeRuleVersions).values({
    badgeId: def.id,
    version: 1,
    tree: input.tree,
    design: input.design,
    applyMode: "future",
    changedBy: auth.user.email,
    note: "Création",
  });
  const [badge] = await loadStudioBadges([def.id]);
  return NextResponse.json({ badge }, { status: 201 });
}
