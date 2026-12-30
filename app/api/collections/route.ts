import { mcpLanguage } from '@/lib/mcp-localization';
import { translate } from '@/lib/translations';
import { paginateQuery } from '@/lib/paginated-query';
import { publicIdentityJson } from '@/lib/public-identity';
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { collections, collectionPrompts, activities } from "@/db/schema";
import { or, eq, sql } from "drizzle-orm";
import { ensureSeeded } from "@/lib/seed";
import { getCurrentUser, errText } from "@/lib/server-user";
import { toIso } from "@/lib/queries";
import { promptAccessResponse } from "@/lib/prompt-access";
import { requireVerifiedEmail } from "@/lib/auth/verification";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  await ensureSeeded();
  const user = await getCurrentUser(req);
  if (!user) return publicIdentityJson(req, { collections: [] }, { headers: { "cache-control": "no-store" } });

  const rows = await paginateQuery<{
    id: string;
    name: string;
    description: string;
    owner_email: string;
    owner_name: string;
    is_shared: boolean;
    created_at: Date;
    prompt_count: number;
    prompts: { id: string; title: string }[];
  }>(sql`
    SELECT col.id, col.name, col.description, col.owner_email, col.owner_name, col.is_shared, col.created_at,
      (SELECT count(*)::int FROM (SELECT * FROM collection_prompts WHERE collection_id IN (SELECT id FROM collections WHERE deleted_at IS NULL) AND prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) cp JOIN (SELECT * FROM prompts WHERE deleted_at IS NULL) p ON p.id=cp.prompt_id WHERE cp.collection_id = col.id AND (p.author_email=${user.email} OR (p.status='published' AND p.visibility='team'))) AS prompt_count,
      ${new URL(req.url).searchParams.has('page') ? sql`'[]'::json` : sql`COALESCE((SELECT json_agg(json_build_object('id',p.id,'title',p.title) ORDER BY cp.added_at DESC,p.id)
        FROM collection_prompts cp JOIN prompts p ON p.id=cp.prompt_id WHERE cp.collection_id=col.id AND p.deleted_at IS NULL AND (p.author_email=${user.email} OR (p.status='published' AND p.visibility='team'))),'[]'::json)`} AS prompts
    FROM (SELECT * FROM collections WHERE deleted_at IS NULL) col
    WHERE col.owner_email = ${user.email} OR (col.is_shared = true AND col.owner_email <> ${user.email})
    ORDER BY col.created_at DESC,col.id
  `, req, 'collections');

  return publicIdentityJson(req,
    {
      pagination: rows.pagination,
      collections: rows.rows.map((r) => ({
        id: r.id,
        canDelete: r.owner_email === user.email,
        name: r.name,
        description: r.description,
        ownerEmail: r.owner_email,
        ownerName: r.owner_name,
        isShared: r.is_shared,
        createdAt: toIso(r.created_at),
        promptCount: r.prompt_count,
        prompts: r.prompts ?? [],
      })),
    },
    { headers: { "cache-control": "no-store" } },
  );
}

export async function POST(req: Request) {
  await ensureSeeded();
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, "ai.models.sign.in.required") }, { status: 401 });
  const b = (await req.json()) as { name?: string; description?: string; isShared?: boolean; promptIds?: string[] };
  const name = (b.name ?? "").trim();
  if (!name) return NextResponse.json({ error: errText(req, "collections.collection.name.is.required") }, { status: 400 });
  if (b.isShared ?? true) {
    const unverified = await requireVerifiedEmail(req, user.email, "collection.share");
    if (unverified) return unverified;
  }
  for (const id of b.promptIds ?? []) {
    if (typeof id !== 'string' || (await promptAccessResponse(req, id))) return NextResponse.json({ error: translate(mcpLanguage(req), "server.messages.prompt.inaccessible") }, { status: 404 });
  }

  const [row] = await db
    .insert(collections)
    .values({
      name: name.slice(0, 80),
      description: (b.description ?? "").trim().slice(0, 300),
      ownerEmail: user.email,
      ownerName: user.name,
      isShared: b.isShared ?? true,
    })
    .returning({ id: collections.id });

  for (const pid of b.promptIds ?? []) {
    await db.insert(collectionPrompts).values({ collectionId: row.id, promptId: pid }).onConflictDoNothing();
  }

  await db.insert(activities).values({
    type: "collection",
    collectionId: row.id,
    actorEmail: user.email,
    actorName: user.name,
    promptId: null,
    promptTitle: name,
    detail: b.isShared ? "created a shared collection" : "created a private collection",
  });

  return NextResponse.json({ id: row.id }, { status: 201 });
}
