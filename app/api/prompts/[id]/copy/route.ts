import { promptAccessResponse } from '@/lib/prompt-access';
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { promptCopies, activities } from "@/db/schema";
import { sql } from "drizzle-orm";
import { getCurrentUser, errText } from "@/lib/server-user";
import { isSameOrigin } from '@/lib/request-origin';
import { activeWorkspace } from '@/lib/workspace-context';

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: errText(req, "ai.models.invalid.request") }, { status: 403 });
  const { id } = await params;
  const accessDenied = await promptAccessResponse(req, id);
  if (accessDenied) return accessDenied;
  const user = await getCurrentUser(req);
  if (!user && activeWorkspace()) return NextResponse.json({ error: errText(req, "prompts.id.copy.sign.in.to.copy.prompts") }, { status: 401 });

  const [exists] = await db.execute<{ title: string }>(
    sql`SELECT title FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) prompts WHERE id = ${id} AND status = 'published' AND (visibility='team' OR author_email=${user?.email ?? ''})`,
  ).then((r) => r.rows);
  if (!exists) return NextResponse.json({ error: errText(req, "prompts.id.copy.prompt.not.found") }, { status: 404 });

  const copyCount = await db.transaction(async (tx) => {
    // Empty identity denotes a guest, never a synthetic account or an email address.
    await tx.insert(promptCopies).values({ promptId: id, userEmail: user?.email ?? '' });
    await tx.insert(activities).values({
      type: "copy",
      actorEmail: user?.email ?? '',
      actorName: user?.name ?? 'Visitor',
      promptId: id,
      promptTitle: exists.title,
      detail: "copied this prompt",
    });

    const [count] = await tx.execute<{ n: number }>(
      sql`SELECT count(*)::int AS n FROM (SELECT * FROM prompt_copies WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) prompt_copies WHERE prompt_id = ${id}`,
    ).then((r) => r.rows);
    return count?.n ?? 1;
  });
  return NextResponse.json({ ok: true, copyCount });
}
