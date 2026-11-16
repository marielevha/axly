import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { aiModels } from "@/db/schema";
import { and, eq, ne, sql } from "drizzle-orm";
import { ensureSeeded } from "@/lib/seed";
import { ensureAiModels, isReservedModel, slugifyModel } from "@/lib/ai-models";
import { getCurrentUser, getRole, roleAtLeast, errText } from "@/lib/server-user";

export const dynamic = "force-dynamic";

async function guardAdmin(req: Request) {
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, "Connexion requise.", "Sign in required.") }, { status: 401 });
  if (!roleAtLeast(await getRole(req), "Administrateur")) {
    return NextResponse.json({ error: errText(req, "Seuls les administrateurs peuvent gérer les modèles.", "Only administrators can manage models.") }, { status: 403 });
  }
  return null;
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeeded();
  await ensureAiModels();
  const denied = await guardAdmin(req);
  if (denied) return denied;

  const { id } = await params;
  let body: { name?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: errText(req, "Requête invalide.", "Invalid request.") }, { status: 400 });
  }
  const name = (body.name ?? "").trim().replace(/\s+/g, " ");
  if (name.length < 2) {
    return NextResponse.json({ error: errText(req, "Le nom est obligatoire (2 caractères minimum).", "Name is required (2 characters minimum).") }, { status: 400 });
  }
  if (name.length > 60) {
    return NextResponse.json({ error: errText(req, "Le nom est trop long (60 caractères max).", "Name is too long (60 characters max).") }, { status: 400 });
  }
  if (isReservedModel(name)) {
    return NextResponse.json({ error: errText(req, "« Tous modèles » existe déjà par défaut.", "\"Any model\" already exists by default.") }, { status: 409 });
  }

  const [current] = await db.select().from(aiModels).where(eq(aiModels.id, id)).limit(1);
  if (!current) return NextResponse.json({ error: errText(req, "Modèle introuvable.", "Model not found.") }, { status: 404 });

  const slug = slugifyModel(name);
  const clash = await db
    .select({ id: aiModels.id })
    .from(aiModels)
    .where(and(eq(aiModels.slug, slug), ne(aiModels.id, id)));
  if (clash.length > 0) {
    return NextResponse.json({ error: errText(req, "Un autre modèle porte déjà ce nom.", "Another model already uses this name.") }, { status: 409 });
  }

  await db.update(aiModels).set({ name, slug }).where(eq(aiModels.id, id));
  // prompts store the model by name: keep them in sync
  await db.execute(sql`UPDATE prompts SET ai_model = ${name} WHERE ai_model = ${current.name}`);

  return NextResponse.json({ model: { id, name, slug } });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeeded();
  await ensureAiModels();
  const denied = await guardAdmin(req);
  if (denied) return denied;

  const { id } = await params;
  const [current] = await db.select().from(aiModels).where(eq(aiModels.id, id)).limit(1);
  if (!current) return NextResponse.json({ error: errText(req, "Modèle introuvable.", "Model not found.") }, { status: 404 });

  const used = await db.execute<{ count: number }>(sql`SELECT count(*)::int AS count FROM prompts WHERE ai_model = ${current.name}`);
  if ((used.rows[0]?.count ?? 0) > 0) {
    return NextResponse.json(
      { error: errText(req, "Des prompts recommandent encore ce modèle. Changez-les d'abord.", "Prompts still recommend this model. Change them first.") },
      { status: 409 },
    );
  }

  await db.delete(aiModels).where(eq(aiModels.id, id));
  return NextResponse.json({ ok: true });
}
