import { promptAccessResponse } from '@/lib/prompt-access';
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { promptCopies, activities } from "@/db/schema";
import { sql, eq } from "drizzle-orm";
import { getCurrentUser, errText } from "@/lib/server-user";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  const accessDenied = await promptAccessResponse(req, id);
  if (accessDenied) return accessDenied;
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, "Connectez-vous pour copier des prompts.", "Sign in to copy prompts.") }, { status: 401 });

  const [exists] = await db.execute<{ title: string }>(
    sql`SELECT title FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) prompts WHERE id = ${id} AND status = 'published'`,
  ).then((r) => r.rows);
  if (!exists) return NextResponse.json({ error: errText(req, "Prompt introuvable.", "Prompt not found.") }, { status: 404 });

  await db.insert(promptCopies).values({ promptId: id, userEmail: user.email });
  await db.insert(activities).values({
    type: "copy",
    actorEmail: user.email,
    actorName: user.name,
    promptId: id,
    promptTitle: exists.title,
    detail: "copied this prompt",
  });

  const [count] = await db.execute<{ n: number }>(
    sql`SELECT count(*)::int AS n FROM (SELECT * FROM prompt_copies WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) prompt_copies WHERE prompt_id = ${id}`,
  ).then((r) => r.rows);
  return NextResponse.json({ ok: true, copyCount: count?.n ?? 1 });
}
