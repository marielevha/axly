import { db } from "@/lib/db";
import { sql } from "drizzle-orm";
import { toIso } from "@/lib/studio";
import type { StudioChallenge } from "@/lib/badge-rules";

export async function listStudioChallenges(): Promise<StudioChallenge[]> {
  const res = await db.execute<{
    id: string;
    title: string;
    description: string;
    category_id: string | null;
    category_name: string | null;
    starts_at: string;
    ends_at: string;
    status: string;
    participants: number;
    prompts: number;
  }>(sql`
    SELECT ch.id, ch.title, ch.description, ch.category_id, c.name AS category_name, ch.starts_at, ch.ends_at, ch.status,
      (SELECT count(DISTINCT p.author_email)::int FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p WHERE p.challenge_id = ch.id AND p.status = 'published') AS participants,
      (SELECT count(*)::int FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p WHERE p.challenge_id = ch.id AND p.status = 'published') AS prompts
    FROM challenges ch LEFT JOIN categories c ON c.id = ch.category_id
    ORDER BY ch.status ASC, ch.ends_at DESC
  `);
  return res.rows.map((r) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    categoryId: r.category_id,
    categoryName: r.category_name,
    startsAt: toIso(r.starts_at) ?? "",
    endsAt: toIso(r.ends_at) ?? "",
    status: r.status === "archived" ? "archived" : "active",
    participants: Number(r.participants),
    prompts: Number(r.prompts),
  }));
}

export function parseChallenge(b: Record<string, unknown>, lang: "fr" | "en") {
  const title = typeof b.title === "string" ? b.title.trim().slice(0, 80) : "";
  if (title.length < 3) return { error: lang === "fr" ? "Le thème du défi doit faire au moins 3 caractères." : "The challenge theme must be at least 3 characters." };
  const startsAt = new Date(String(b.startsAt ?? ""));
  const endsAt = new Date(String(b.endsAt ?? ""));
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()))
    return { error: lang === "fr" ? "Indiquez une date de début et de fin." : "Set a start and end date." };
  if (endsAt <= startsAt) return { error: lang === "fr" ? "La fin doit être après le début." : "The end must be after the start." };
  const categoryId = typeof b.categoryId === "string" && /^[0-9a-f-]{36}$/i.test(b.categoryId) ? b.categoryId : null;
  return {
    value: {
      title,
      description: typeof b.description === "string" ? b.description.trim().slice(0, 500) : "",
      categoryId,
      startsAt,
      endsAt,
    },
  };
}


/**
 * Validates attaching a prompt to a challenge: the challenge must be ongoing,
 * and when it targets a category the prompt must be in that category.
 * Returns the id to store (null = no challenge).
 */
export async function resolveChallenge(
  challengeId: unknown,
  categoryId: string | null,
  lang: "fr" | "en",
  keepId?: string | null,
): Promise<{ id: string | null } | { error: string }> {
  if (!challengeId) return { id: null };
  if (typeof challengeId !== "string" || !/^[0-9a-f-]{36}$/i.test(challengeId))
    return { error: lang === "fr" ? "Défi invalide." : "Invalid challenge." };
  const res = await db.execute<{ category_id: string | null; ongoing: boolean; title: string }>(sql`
    SELECT category_id, (status = 'active' AND starts_at <= now() AND ends_at >= now()) AS ongoing, title
    FROM challenges WHERE id = ${challengeId}::uuid
  `);
  const ch = res.rows[0];
  if (!ch) return { error: lang === "fr" ? "Ce défi n'existe plus." : "This challenge no longer exists." };
  if (!ch.ongoing && challengeId !== keepId)
    return { error: lang === "fr" ? "Ce défi n'est pas en cours." : "This challenge is not running." };
  if (ch.category_id && ch.category_id !== categoryId)
    return {
      error:
        lang === "fr"
          ? `Le défi « ${ch.title} » est réservé à une catégorie précise : choisissez-la pour participer.`
          : `The "${ch.title}" challenge is limited to one category: pick it to take part.`,
    };
  return { id: challengeId };
}
