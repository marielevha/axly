import { NextResponse } from "next/server";
import { countPromptReferences } from '@/lib/trash';
import { db } from "@/lib/db";
import { categories } from "@/db/schema";
import { and, eq, ne, sql } from "drizzle-orm";
import { ensureSeeded } from "@/lib/seed";
import { getCurrentUser, getRole, roleAtLeast, errText } from "@/lib/server-user";

export const dynamic = "force-dynamic";

function slugify(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "categorie";
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeeded();
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, "ai.models.sign.in.required") }, { status: 401 });
  if (!roleAtLeast(await getRole(req), "Administrateur")) {
    return NextResponse.json({ error: errText(req, "categories.id.only.administrators.can.manage.categories") }, { status: 403 });
  }

  const { id } = await params;
  let body: { name?: string; description?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: errText(req, "ai.models.invalid.request") }, { status: 400 });
  }

  const name = (body.name ?? "").trim();
  if (!name) {
    return NextResponse.json({ error: errText(req, "categories.id.name.is.required") }, { status: 400 });
  }
  if (name.length > 60) {
    return NextResponse.json({ error: errText(req, "ai.models.name.is.too.long.60.characters.max") }, { status: 400 });
  }

  const slug = slugify(name);
  const clash = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.slug, slug), ne(categories.id, id)));
  if (clash.length > 0) {
    return NextResponse.json({ error: errText(req, "categories.id.another.category.already.uses.this.name") }, { status: 409 });
  }

  const [updated] = await db
    .update(categories)
    .set({ name, slug, description: (body.description ?? "").trim().slice(0, 200) })
    .where(eq(categories.id, id))
    .returning();
  if (!updated) {
    return NextResponse.json({ error: errText(req, "categories.id.category.not.found") }, { status: 404 });
  }

  return NextResponse.json({ category: { id: updated.id, name: updated.name, slug: updated.slug } });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeeded();
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, "ai.models.sign.in.required") }, { status: 401 });
  if (!roleAtLeast(await getRole(req), "Administrateur")) {
    return NextResponse.json({ error: errText(req, "categories.id.only.administrators.can.manage.categories") }, { status: 403 });
  }

  const { id } = await params;

  const used = await countPromptReferences(req, 'category_id', id);
  if (used > 0) {
    return NextResponse.json(
      {
        error: errText(req, "categories.id.prompts.still.use.this.category.move.them.first"),
      },
      { status: 409 },
    );
  }

  const [deleted] = await db.delete(categories).where(eq(categories.id, id)).returning();
  if (!deleted) {
    return NextResponse.json({ error: errText(req, "categories.id.category.not.found") }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
