import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sql } from "drizzle-orm";
import { ensureSeeded } from "@/lib/seed";
import { listPrompts } from "@/lib/queries";
import { getCurrentUser, getRole, roleAtLeast, errText } from "@/lib/server-user";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  await ensureSeeded();
  const user = await getCurrentUser(req);
  if (!roleAtLeast(await getRole(req), "Administrateur")) {
    return NextResponse.json({ error: errText(req, "Réservé aux administrateurs.", "Administrators only.") }, { status: 403 });
  }
  const url = new URL(req.url);
  const days = Math.min(Number(url.searchParams.get("days") ?? 30) || 30, 90);
  const format = url.searchParams.get("format");

  const [promptSeries, copySeries, ratingSeries, commentSeries, categorySplit, contributorRows, popular, bestRated] =
    await Promise.all([
      db.execute<{ day: string; n: number }>(sql`
        SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
          (SELECT count(*)::int FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p WHERE p.status = 'published' AND date_trunc('day', p.created_at) = d.day) AS n
        FROM generate_series(date_trunc('day', now()) - ${`${days - 1} days`}::interval, date_trunc('day', now()), '1 day') AS d(day)
        ORDER BY d.day
      `),
      db.execute<{ day: string; n: number }>(sql`
        SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
          (SELECT count(*)::int FROM (SELECT * FROM prompt_copies WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) c WHERE date_trunc('day', c.created_at) = d.day) AS n
        FROM generate_series(date_trunc('day', now()) - ${`${days - 1} days`}::interval, date_trunc('day', now()), '1 day') AS d(day)
        ORDER BY d.day
      `),
      db.execute<{ day: string; n: number }>(sql`
        SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
          (SELECT count(*)::int FROM (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) r WHERE date_trunc('day', r.created_at) = d.day) AS n
        FROM generate_series(date_trunc('day', now()) - ${`${days - 1} days`}::interval, date_trunc('day', now()), '1 day') AS d(day)
        ORDER BY d.day
      `),
      db.execute<{ day: string; n: number }>(sql`
        SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
          (SELECT count(*)::int FROM (SELECT * FROM comments WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) c WHERE date_trunc('day', c.created_at) = d.day) AS n
        FROM generate_series(date_trunc('day', now()) - ${`${days - 1} days`}::interval, date_trunc('day', now()), '1 day') AS d(day)
        ORDER BY d.day
      `),
      db.execute<{ name: string; value: number }>(sql`
        SELECT c.name, (SELECT count(*)::int FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p WHERE p.category_id = c.id AND p.status = 'published' AND p.visibility = 'team') AS value
        FROM categories c WHERE c.status = 'approved' ORDER BY value DESC
      `),
      db.execute<{ name: string; prompt_count: number; copies: number; reviews: number }>(sql`
        SELECT pr.name,
          (SELECT count(*)::int FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p WHERE p.author_email = pr.email AND p.status = 'published') AS prompt_count,
          (SELECT count(*)::int FROM (SELECT * FROM prompt_copies WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) c JOIN (SELECT * FROM prompts WHERE deleted_at IS NULL) p ON p.id = c.prompt_id WHERE p.author_email = pr.email) AS copies,
          (SELECT count(*)::int FROM (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) r JOIN (SELECT * FROM prompts WHERE deleted_at IS NULL) p ON p.id = r.prompt_id WHERE p.author_email = pr.email) AS reviews
        FROM profiles pr ORDER BY prompt_count DESC LIMIT 10
      `),
      listPrompts({ viewerEmail: user?.email ?? null, sort: "popular", limit: 6 }),
      listPrompts({ viewerEmail: user?.email ?? null, sort: "rating", limit: 6 }),
    ]);

  const payload = {
    days,
    promptSeries: promptSeries.rows.map((r) => ({ day: r.day, n: r.n })),
    copySeries: copySeries.rows.map((r) => ({ day: r.day, n: r.n })),
    ratingSeries: ratingSeries.rows.map((r) => ({ day: r.day, n: r.n })),
    commentSeries: commentSeries.rows.map((r) => ({ day: r.day, n: r.n })),
    categorySplit: categorySplit.rows.map((r) => ({ name: r.name, value: r.value })),
    contributors: contributorRows.rows.map((r) => ({
      name: r.name,
      prompts: r.prompt_count,
      copies: r.copies,
      reviews: r.reviews,
    })),
    popular: popular.map((p) => ({ id: p.id, title: p.title, copies: p.copyCount, rating: p.avgRating })),
    bestRated: bestRated.map((p) => ({ id: p.id, title: p.title, copies: p.copyCount, rating: p.avgRating })),
  };

  if (format === "csv") {
    const rows = [
      "date,prompts_published,copies,reviews,comments",
      ...payload.promptSeries.map((r, i) =>
        [r.day, r.n, payload.copySeries[i]?.n ?? 0, payload.ratingSeries[i]?.n ?? 0, payload.commentSeries[i]?.n ?? 0].join(","),
      ),
    ].join("\n");
    return new NextResponse(rows, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": 'attachment; filename="axly-analytics.csv"',
      },
    });
  }

  return NextResponse.json(payload, { headers: { "cache-control": "no-store" } });
}
