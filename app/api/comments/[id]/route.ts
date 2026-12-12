import { and as _liveAnd } from 'drizzle-orm';
import { liveContent as _liveContent } from '@/lib/live-content';
import { promptAccessResponse } from '@/lib/prompt-access';
import { NextResponse } from "next/server";
import { requireVerifiedEmail } from '@/lib/auth/verification';
import { db } from "@/lib/db";
import { comments } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getCurrentUser, getRole, roleAtLeast, errText } from "@/lib/server-user";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Params) {
  const { id } = await params;
  const accessDenied = await promptAccessResponse(req, id, true);
  if (accessDenied) return accessDenied;
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, "Connexion requise.", "Sign in required.") }, { status: 401 });
  const unverified = await requireVerifiedEmail(req, user.email, "comment.edit");
  if (unverified) return unverified;
  const [existing] = await db.select().from(comments).where(_liveAnd(_liveContent('comments'), eq(comments.id, id))).limit(1);
  if (!existing) return NextResponse.json({ error: errText(req, "Commentaire introuvable.", "Comment not found.") }, { status: 404 });
  if (existing.authorEmail !== user.email) {
    return NextResponse.json({ error: errText(req, "Vous ne pouvez modifier que vos propres commentaires.", "You can only edit your own comments.") }, { status: 403 });
  }
  const b = (await req.json()) as { body?: string };
  const body = (b.body ?? "").trim();
  if (!body) return NextResponse.json({ error: errText(req, "Le commentaire ne peut pas être vide.", "Comment cannot be empty.") }, { status: 400 });
  await db.update(comments).set({ body, editedAt: new Date() }).where(_liveAnd(_liveContent('comments'), eq(comments.id, id)));
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request, { params }: Params) {
  const { id } = await params;
  const accessDenied = await promptAccessResponse(req, id, true);
  if (accessDenied) return accessDenied;
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, "Connexion requise.", "Sign in required.") }, { status: 401 });
  const [existing] = await db.select().from(comments).where(_liveAnd(_liveContent('comments'), eq(comments.id, id))).limit(1);
  if (!existing) return NextResponse.json({ error: errText(req, "Commentaire introuvable.", "Comment not found.") }, { status: 404 });
  if (existing.authorEmail !== user.email && !roleAtLeast(await getRole(req), "Modérateur")) {
    return NextResponse.json({ error: errText(req, "Seul l'auteur ou un modérateur peut supprimer ce commentaire.", "Only the author or a moderator can delete this comment.") }, { status: 403 });
  }
  // delete children first (cascade handles it, but explicit is safer)
  await db.delete(comments).where(_liveAnd(_liveContent('comments'), eq(comments.parentId, id)));
  await db.delete(comments).where(_liveAnd(_liveContent('comments'), eq(comments.id, id)));
  return NextResponse.json({ ok: true });
}
