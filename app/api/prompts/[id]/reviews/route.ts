import { and as _liveAnd } from 'drizzle-orm';
import { liveContent as _liveContent } from '@/lib/live-content';
import { promptAccessResponse } from '@/lib/prompt-access';
import { NextResponse } from "next/server";
import { requireVerifiedEmail } from '@/lib/auth/verification';
import { db } from "@/lib/db";
import { reviews, prompts, activities, notifications } from "@/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { getCurrentUser, getRequestLang, errText, refreshBadges } from "@/lib/server-user";
import { getPromptById, getTopPrompts, getRatingDistribution, getGlobalAvgRating, MIN_REVIEWS, toIso } from "@/lib/queries";
import { maybeAwardTop3 } from "@/lib/server-user";
import { sendTop3Email } from "@/lib/mail";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Params) {
  const { id } = await params;
  const accessDenied = await promptAccessResponse(req, id);
  if (accessDenied) return accessDenied;
  const user = await getCurrentUser(req);
  const rows = await db.execute<{
    id: string;
    user_email: string;
    user_name: string;
    rating: number;
    comment: string;
    created_at: Date;
    updated_at: Date;
  }>(sql`
    SELECT id, user_email, user_name, rating, comment, created_at, updated_at
    FROM (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) reviews WHERE prompt_id = ${id} ORDER BY created_at DESC
  `);
  const dist = await getRatingDistribution(id);
  return NextResponse.json(
    {
      reviews: rows.rows.map((r) => ({
        id: r.id,
        promptId: id,
        userEmail: r.user_email,
        userName: r.user_name,
        rating: r.rating,
        comment: r.comment,
        createdAt: toIso(r.updated_at),
        isMine: user?.email === r.user_email,
      })),
      distribution: dist,
    },
    { headers: { "cache-control": "no-store" } },
  );
}

interface ReviewBody {
  rating?: number;
  comment?: string;
}

export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  const accessDenied = await promptAccessResponse(req, id);
  if (accessDenied) return accessDenied;
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, "Connectez-vous pour évaluer des prompts.", "Sign in to review prompts.") }, { status: 401 });
  const unverified = await requireVerifiedEmail(req, user.email, "review.create");
  if (unverified) return unverified;

  const [prompt] = await db.select().from(prompts).where(_liveAnd(_liveContent('prompts'), eq(prompts.id, id))).limit(1);
  if (!prompt) return NextResponse.json({ error: errText(req, "Prompt introuvable.", "Prompt not found.") }, { status: 404 });
  if (prompt.authorEmail === user.email) {
    return NextResponse.json({ error: errText(req, "Vous ne pouvez pas évaluer votre propre prompt.", "You cannot review your own prompt.") }, { status: 403 });
  }
  const b = (await req.json()) as ReviewBody;
  const rating = Number(b.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return NextResponse.json({ error: errText(req, "La note doit être comprise entre 1 et 5 étoiles.", "Rating must be between 1 and 5 stars.") }, { status: 400 });
  }
  const comment = (b.comment ?? "").trim().slice(0, 600);

  // upsert: one rating per user per prompt, editable
  const existing = await db
    .select()
    .from(reviews)
    .where(_liveAnd(_liveContent('reviews'), and(eq(reviews.promptId, id), eq(reviews.userEmail, user.email))))
    .limit(1);

  let isNew = false;
  if (existing.length > 0) {
    await db
      .update(reviews)
      .set({ rating, comment, updatedAt: new Date() })
      .where(_liveAnd(_liveContent('reviews'), eq(reviews.id, existing[0].id)));
  } else {
    isNew = true;
    await db.insert(reviews).values({
      promptId: id,
      userEmail: user.email,
      userName: user.name,
      rating,
      comment,
    });
    await db.insert(activities).values({
      type: "review",
      actorEmail: user.email,
      actorName: user.name,
      promptId: id,
      promptTitle: prompt.title,
      detail: `rated it ${rating}/5`,
    });
    const lang = getRequestLang(req);
    await db.insert(notifications).values({
      userEmail: prompt.authorEmail,
      type: "review",
      title: lang === "fr" ? `${user.name} a évalué votre prompt` : `${user.name} reviewed your prompt`,
      body:
        lang === "fr"
          ? `${prompt.title} — ${rating}/5${comment ? ` : « ${comment.slice(0, 80)} »` : ""}`
          : `${prompt.title} — ${rating}/5${comment ? `: “${comment.slice(0, 80)}”` : ""}`,
      promptId: id,
    });
    // badges: the author may reach "Community Favorite", the reviewer "Knowledge Builder"
    await refreshBadges(prompt.authorEmail, { lang });
    await refreshBadges(user.email, { lang });
  }

  // Top 3 detection: did this prompt just enter the Top 3?
  const top3 = await getTopPrompts("all", null, prompt.authorEmail, 3);
  const inTop3 = top3.some((p) => p.id === id);
  let top3Reached = false;
  if (inTop3 && isNew) {
    const countRes = await db.execute<{ n: number }>(
      sql`SELECT count(*)::int AS n FROM (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) reviews WHERE prompt_id = ${id}`,
    );
    const count = countRes.rows[0];
    if ((count?.n ?? 0) >= MIN_REVIEWS) {
      const wasRankedRes = await db.execute<{ n: number }>(
        sql`SELECT count(*)::int AS n FROM (SELECT * FROM notifications WHERE (prompt_id IS NULL OR prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL))) notifications WHERE prompt_id = ${id} AND type = 'top3'`,
      );
      const wasRanked = wasRankedRes.rows[0];
      if ((wasRanked?.n ?? 0) === 0) {
        top3Reached = true;
        const lang = getRequestLang(req);
        await db.insert(notifications).values({
          userEmail: prompt.authorEmail,
          type: "top3",
          title:
            lang === "fr"
              ? "🎉 Top 3 ! Votre prompt monte sur le podium"
              : "🎉 Top 3! Your prompt hit the podium",
          body:
            lang === "fr"
              ? `${prompt.title} vient d'entrer dans le Top 3 du hub. Axly est fier de vous !`
              : `${prompt.title} just entered the Top 3 of the hub. Axly is proud of you!`,
          promptId: id,
        });
        await db.insert(activities).values({
          type: "top3",
          actorEmail: prompt.authorEmail,
          actorName: prompt.authorName,
          promptId: id,
          promptTitle: prompt.title,
          detail: "reached the Top 3",
        });
        const isNewBadge = await maybeAwardTop3(prompt.authorEmail, id);
        // Personalized email to the author, with their Top 3 badge.
        // Never blocks the review; failures are swallowed inside sendMail.
        const rank = top3.findIndex((p) => p.id === id) + 1;
        await sendTop3Email({
          to: prompt.authorEmail,
          name: prompt.authorName,
          promptTitle: prompt.title,
          rank: rank > 0 ? rank : 3,
          isNewBadge,
          lang,
        });
      }
    }
  }

  return NextResponse.json({ ok: true, top3Reached });
}
