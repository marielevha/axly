
import { translate } from "@/lib/translations";
import { NextResponse } from "next/server";
import { detachPromptReference } from '@/lib/trash';
import { db } from "@/lib/db";
import { categories, prompts, notifications } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { ensureSeeded } from "@/lib/seed";
import { getCurrentUser, getRole, roleAtLeast, errText, getRequestLang } from "@/lib/server-user";

export const dynamic = "force-dynamic";

/**
 * POST /api/categories/:id/review — moderators and admins.
 * Body: { action: "approve" | "reject", name?: string, reason?: string }
 *  - approve: category becomes visible to everyone (optionally renamed)
 *  - reject: prompts filed under it become "uncategorized", the proposal is removed
 * The proposer gets an in-app notification either way.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeeded();
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, "ai.models.sign.in.required") }, { status: 401 });
  if (!roleAtLeast(await getRole(req), "Modérateur")) {
    return NextResponse.json({ error: errText(req, "categories.id.review.only.moderators.and.administrators.can.review.categories") }, { status: 403 });
  }

  const { id } = await params;
  let body: { action?: string; name?: string; reason?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: errText(req, "ai.models.invalid.request") }, { status: 400 });
  }

  const [cat] = await db
    .select()
    .from(categories)
    .where(and(eq(categories.id, id), eq(categories.status, "pending")))
    .limit(1);
  if (!cat) {
    return NextResponse.json({ error: errText(req, "ai.models.id.review.proposal.not.found.or.already.handled") }, { status: 404 });
  }

  const lang = getRequestLang(req);
  const reason = (body.reason ?? "").trim().slice(0, 200);

  if (body.action === "approve") {
    await db.update(categories).set({ status: "approved" }).where(eq(categories.id, id));
    if (cat.proposedByEmail) {
      await db.insert(notifications).values({
        userEmail: cat.proposedByEmail,
        type: "category",
        title:
          translate(lang, "categories.id.review.your.category.is.approved", { name: cat.name }),
        body:
          translate(lang, "categories.id.review.it.is.now.visible.to.everyone.in.the"),
      });
    }
    return NextResponse.json({ ok: true, status: "approved" });
  }

  if (body.action === "reject") {
    await detachPromptReference(req, 'category_id', id, null);
    await db.delete(categories).where(eq(categories.id, id));
    if (cat.proposedByEmail) {
      await db.insert(notifications).values({
        userEmail: cat.proposedByEmail,
        type: "category",
        title:
          translate(lang, "categories.id.review.your.category.was.not.accepted", { name: cat.name }),
        body:
          (translate(lang, "categories.id.review.the.related.prompts.moved.to.uncategorized.you.can")) +
          (reason ? (translate(lang, "ai.models.id.review.reason", { reason: reason })) : ""),
      });
    }
    return NextResponse.json({ ok: true, status: "rejected" });
  }

  return NextResponse.json({ error: errText(req, "ai.models.id.review.invalid.action") }, { status: 400 });
}
