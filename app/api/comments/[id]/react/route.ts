import { and as _liveAnd } from 'drizzle-orm';
import { liveContent as _liveContent } from '@/lib/live-content';
import { promptAccessResponse } from '@/lib/prompt-access';
import { NextResponse } from "next/server";
import { requireVerifiedEmail } from '@/lib/auth/verification';
import { db } from "@/lib/db";
import { commentReactions } from "@/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { getCurrentUser, errText } from "@/lib/server-user";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const ALLOWED = ["👏", "🔥", "💡", "❤️", "😄"];

export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  const accessDenied = await promptAccessResponse(req, id, true);
  if (accessDenied) return accessDenied;
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, "Connectez-vous pour réagir.", "Sign in to react.") }, { status: 401 });
  const unverified = await requireVerifiedEmail(req, user.email, "comment.react");
  if (unverified) return unverified;
  const b = (await req.json()) as { emoji?: string };
  const emoji = b.emoji ?? "";
  if (!ALLOWED.includes(emoji)) {
    return NextResponse.json({ error: errText(req, "Réaction non prise en charge.", "Unsupported reaction.") }, { status: 400 });
  }
  const existing = await db
    .select()
    .from(commentReactions)
    .where(
      _liveAnd(_liveContent('commentReactions'), and(
        eq(commentReactions.commentId, id),
        eq(commentReactions.userEmail, user.email),
        eq(commentReactions.emoji, emoji),
      )),
    )
    .limit(1);
  if (existing.length > 0) {
    await db
      .delete(commentReactions)
      .where(
        _liveAnd(_liveContent('commentReactions'), and(
          eq(commentReactions.commentId, id),
          eq(commentReactions.userEmail, user.email),
          eq(commentReactions.emoji, emoji),
        )),
      );
    return NextResponse.json({ ok: true, active: false });
  }
  await db.insert(commentReactions).values({ commentId: id, userEmail: user.email, emoji });
  return NextResponse.json({ ok: true, active: true });
}
