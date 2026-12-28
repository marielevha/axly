import { paginateQuery } from '@/lib/paginated-query';
import { publicIdentityJson } from '@/lib/public-identity';
import { listPromptsPage } from '@/lib/queries';
import { pageSizeFor } from '@/lib/pagination-config';
import { positiveInteger } from '@/lib/pagination';
import { and as _liveAnd } from 'drizzle-orm';
import { liveContent as _liveContent } from '@/lib/live-content';
import { NextResponse } from "next/server";
import { moveToTrash } from '@/lib/trash';
import { db } from "@/lib/db";
import { collections, collectionPrompts } from "@/db/schema";
import { and, eq, or, sql } from "drizzle-orm";
import { getCurrentUser, errText } from "@/lib/server-user";

import { promptAccessResponse } from "@/lib/prompt-access";
import { requireVerifiedEmail } from "@/lib/auth/verification";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Params) {
  const { id } = await params;
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, 'ai.models.sign.in.required') }, { status: 401 });
  const [col] = await db.select().from(collections).where(_liveAnd(_liveContent('collections'), eq(collections.id,id))).limit(1);
  if (!col || (col.ownerEmail !== user.email && !col.isShared)) return NextResponse.json({ error: errText(req, 'collections.id.collection.not.found') }, { status: 404 });
  const paramsQuery = new URL(req.url).searchParams;
  if (paramsQuery.get('mode') === 'picker') {
    const result = await listPromptsPage({ viewerEmail:user.email, search:paramsQuery.get('search') ?? undefined, sort:'newest' },positiveInteger(paramsQuery.get('page'),1),pageSizeFor('collectionPrompts'));
    const ids = result.prompts.map(p=>p.id);
    const membership = ids.length ? await db.execute<{prompt_id:string}>(sql`SELECT prompt_id FROM collection_prompts WHERE collection_id=${id} AND prompt_id IN (${sql.join(ids.map(id=>sql`${id}`),sql`,`)})`) : { rows: [] };
    return publicIdentityJson(req, { ...result, includedIds:membership.rows.map(r=>r.prompt_id) }, { headers:{ 'cache-control':'no-store' } });
  }
  const result = await paginateQuery<{id:string;title:string}>(sql`SELECT p.id,p.title FROM collection_prompts cp JOIN prompts p ON p.id=cp.prompt_id WHERE cp.collection_id=${id} AND p.deleted_at IS NULL AND (p.author_email=${user.email} OR (p.status='published' AND p.visibility='team')) ORDER BY cp.added_at DESC,p.id`,req,'collectionPrompts');
  return publicIdentityJson(req,{ prompts:result.rows,pagination:result.pagination },{ headers:{ 'cache-control':'no-store' } });
}

export async function PATCH(req: Request, { params }: Params) {
  const { id } = await params;
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, "ai.models.sign.in.required") }, { status: 401 });
  const [col] = await db.select().from(collections).where(_liveAnd(_liveContent('collections'), eq(collections.id, id))).limit(1);
  if (!col) return NextResponse.json({ error: errText(req, "collections.id.collection.not.found") }, { status: 404 });
  if (col.ownerEmail !== user.email) return NextResponse.json({ error: errText(req, "collections.id.only.the.owner.can.edit") }, { status: 403 });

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
    if (!changed.length) return NextResponse.json({ error: errText(req, "collections.id.collection.not.found") }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}

// Add / remove a prompt from the collection
export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, "ai.models.sign.in.required") }, { status: 401 });
  const [col] = await db
    .select()
    .from(collections)
    .where(_liveAnd(_liveContent('collections'), or(eq(collections.id, id), eq(collections.id, id))))
    .limit(1);
  if (!col) return NextResponse.json({ error: errText(req, "collections.id.collection.not.found") }, { status: 404 });
  // Only the owner (or anyone, for shared collections) can curate
  if (col.ownerEmail !== user.email && !col.isShared) {
    return NextResponse.json({ error: errText(req, "collections.id.this.collection.is.private") }, { status: 403 });
  }

  const b = (await req.json()) as { promptId?: string; action?: string };
  const promptId = b.promptId ?? "";
  if (!promptId) return NextResponse.json({ error: errText(req, "collections.id.promptid.required") }, { status: 400 });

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
  if (!user) return NextResponse.json({ error: errText(req, "ai.models.sign.in.required") }, { status: 401 });
  const [col] = await db.select().from(collections).where(_liveAnd(_liveContent('collections'), eq(collections.id, id))).limit(1);
  if (!col) return NextResponse.json({ error: errText(req, "collections.id.collection.not.found") }, { status: 404 });
  if (col.ownerEmail !== user.email) return NextResponse.json({ error: errText(req, "collections.id.only.the.owner.can.delete") }, { status: 403 });
  return NextResponse.json(await moveToTrash(req, id, 'collection'));
}
