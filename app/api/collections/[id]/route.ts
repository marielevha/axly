import { and as _liveAnd } from 'drizzle-orm';
import { liveContent as _liveContent } from '@/lib/live-content';
import { NextResponse } from "next/server";
import { moveToTrash } from '@/lib/trash';
import { db } from "@/lib/db";
import { collections, collectionPrompts } from "@/db/schema";
import { and, eq, or } from "drizzle-orm";
import { getCurrentUser, errText } from "@/lib/server-user";

import { promptAccessResponse } from "@/lib/prompt-access";
import { requireVerifiedEmail } from "@/lib/auth/verification";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Params) {
  const { id } = await params;
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, "Connexion requise.", "Sign in required.") }, { status: 401 });
  const [col] = await db.select().from(collections).where(_liveAnd(_liveContent('collections'), eq(collections.id, id))).limit(1);
  if (!col) return NextResponse.json({ error: errText(req, "Collection introuvable.", "Collection not found.") }, { status: 404 });
  if (col.ownerEmail !== user.email) return NextResponse.json({ error: errText(req, "Seul le propriétaire peut modifier.", "Only the owner can edit.") }, { status: 403 });

  const b = (await req.json()) as { name?: string; description?: string; isShared?: boolean };
  if (b.isShared === true && !col.isShared) {
    const unverified = await requireVerifiedEmail(req, user.email, "collection.share");
    if (unverified) return unverified;
  }
  const updates: Record<string, unknown> = {};
  if (b.name !== undefined && b.name.trim()) updates.name = b.name.trim().slice(0, 80);
  if (b.description !== undefined) updates.description = b.description.trim().slice(0, 300);
  if (b.isShared !== undefined) updates.isShared = b.isShared;
  if (Object.keys(updates).length > 0) {
    const changed = await db.update(collections).set(updates).where(_liveAnd(_liveContent('collections'), eq(collections.id, id))).returning({ id: collections.id });
    if (!changed.length) return NextResponse.json({ error: errText(req, 'Collection introuvable.', 'Collection not found.') }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}

// Add / remove a prompt from the collection
export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, "Connexion requise.", "Sign in required.") }, { status: 401 });
  const [col] = await db
    .select()
    .from(collections)
    .where(_liveAnd(_liveContent('collections'), or(eq(collections.id, id), eq(collections.id, id))))
    .limit(1);
  if (!col) return NextResponse.json({ error: errText(req, "Collection introuvable.", "Collection not found.") }, { status: 404 });
  // Only the owner (or anyone, for shared collections) can curate
  if (col.ownerEmail !== user.email && !col.isShared) {
    return NextResponse.json({ error: errText(req, "Cette collection est privée.", "This collection is private.") }, { status: 403 });
  }

  const b = (await req.json()) as { promptId?: string; action?: string };
  const promptId = b.promptId ?? "";
  if (!promptId) return NextResponse.json({ error: errText(req, "Identifiant du prompt requis.", "promptId required.") }, { status: 400 });

  const denied = await promptAccessResponse(req, promptId);
  if (denied) return denied;

  const existing = await db
    .select()
    .from(collectionPrompts)
    .where(_liveAnd(_liveContent('collectionPrompts'), and(eq(collectionPrompts.collectionId, id), eq(collectionPrompts.promptId, promptId))))
    .limit(1);

  if (b.action === "remove" && existing.length > 0) {
    await db
      .delete(collectionPrompts)
      .where(_liveAnd(_liveContent('collectionPrompts'), and(eq(collectionPrompts.collectionId, id), eq(collectionPrompts.promptId, promptId))));
    return NextResponse.json({ ok: true, inCollection: false });
  }
  if (existing.length === 0) {
    await db.insert(collectionPrompts).values({ collectionId: id, promptId }).onConflictDoNothing();
  }
  return NextResponse.json({ ok: true, inCollection: true });
}

export async function DELETE(req: Request, { params }: Params) {
  const { id } = await params;
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, "Connexion requise.", "Sign in required.") }, { status: 401 });
  const [col] = await db.select().from(collections).where(_liveAnd(_liveContent('collections'), eq(collections.id, id))).limit(1);
  if (!col) return NextResponse.json({ error: errText(req, "Collection introuvable.", "Collection not found.") }, { status: 404 });
  if (col.ownerEmail !== user.email) return NextResponse.json({ error: errText(req, "Seul le propriétaire peut supprimer.", "Only the owner can delete.") }, { status: 403 });
  return NextResponse.json(await moveToTrash(req, id, 'collection'));
}
