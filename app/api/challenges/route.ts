import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sql } from "drizzle-orm";
import { getCurrentUser } from "@/lib/server-user";
import { NO_STORE, toIso } from "@/lib/studio";

export const dynamic = "force-dynamic";

/** GET /api/challenges — ongoing community challenges (authors can attach a prompt). */
export async function GET(req: Request) {
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ challenges: [] }, { headers: NO_STORE });
  const res = await db.execute<{
    id: string;
    title: string;
    description: string;
    category_id: string | null;
    category_name: string | null;
    starts_at: string;
    ends_at: string;
    participants: number;
  }>(sql`
    SELECT ch.id, ch.title, ch.description, ch.category_id, c.name AS category_name, ch.starts_at, ch.ends_at,
      (SELECT count(DISTINCT p.author_email)::int FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p WHERE p.challenge_id = ch.id AND p.status = 'published') AS participants
    FROM challenges ch LEFT JOIN categories c ON c.id = ch.category_id
    WHERE ch.status = 'active' AND ch.starts_at <= now() AND ch.ends_at >= now()
    ORDER BY ch.ends_at ASC
  `);
  return NextResponse.json(
    {
      challenges: res.rows.map((r) => ({
        id: r.id,
        title: r.title,
        description: r.description,
        categoryId: r.category_id,
        categoryName: r.category_name,
        startsAt: toIso(r.starts_at),
        endsAt: toIso(r.ends_at),
        participants: Number(r.participants),
      })),
    },
    { headers: NO_STORE },
  );
}
