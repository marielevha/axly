import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { aiModels } from "@/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { ensureSeeded } from "@/lib/seed";
import { ensureAiModels, isReservedModel, slugifyModel } from "@/lib/ai-models";
import { getCurrentUser, getRole, roleAtLeast, errText } from "@/lib/server-user";

export const dynamic = "force-dynamic";

/** Max proposals a single member can have waiting at the same time. */
const MAX_PENDING_PER_USER = 3;

/**
 * GET /api/ai-models
 *  - default: validated models + the viewer's own pending proposals
 *  - ?scope=manage (moderators + admins): validated + every pending proposal with its proposer
 */
export async function GET(req: Request) {
  await ensureSeeded();
  await ensureAiModels();
  const user = await getCurrentUser(req);
  const manage = new URL(req.url).searchParams.get("scope") === "manage";
  const canReview = user ? roleAtLeast(await getRole(req), "Modérateur") : false;
  const viewer = user?.email ?? "";

  const rows = await db.execute<{
    id: string;
    name: string;
    slug: string;
    status: string;
    proposed_by_name: string | null;
    created_at: string;
    prompt_count: number;
  }>(sql`
    SELECT m.id, m.name, m.slug, m.status, m.proposed_by_name, m.created_at,
      (SELECT count(*)::int FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p WHERE p.ai_model = m.name AND p.status = 'published') AS prompt_count
    FROM ai_models m
    WHERE m.status = 'approved'
       OR (m.status = 'pending' AND (${manage && canReview} OR m.proposed_by_email = ${viewer}))
    ORDER BY m.name
  `);

  return NextResponse.json(
    {
      models: rows.rows.map((r) => ({
        id: r.id,
        name: r.name,
        slug: r.slug,
        status: r.status === "pending" ? "pending" : "approved",
        promptCount: r.prompt_count,
        proposedByName: r.proposed_by_name,
        createdAt: r.created_at,
      })),
    },
    { headers: { "cache-control": "no-store" } },
  );
}

/**
 * POST /api/ai-models
 *  - moderators + admins: create a validated model right away
 *  - members: propose a model (private and pending until a moderator/admin validates it)
 */
export async function POST(req: Request) {
  await ensureSeeded();
  await ensureAiModels();
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, "Connexion requise.", "Sign in required.") }, { status: 401 });
  const canReview = roleAtLeast(await getRole(req), "Modérateur");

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
  const slug = slugifyModel(name);

  const [existing] = await db
    .select({ id: aiModels.id, status: aiModels.status, name: aiModels.name })
    .from(aiModels)
    .where(eq(aiModels.slug, slug))
    .limit(1);
  if (existing) {
    const msg =
      existing.status === "pending"
        ? errText(req, `« ${existing.name} » a déjà été proposé et attend sa validation.`, `"${existing.name}" has already been proposed and is awaiting validation.`)
        : errText(req, `Le modèle « ${existing.name} » existe déjà — choisissez-le dans la liste.`, `The model "${existing.name}" already exists — pick it from the list.`);
    return NextResponse.json({ error: msg }, { status: 409 });
  }

  if (!canReview) {
    const [mine] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(aiModels)
      .where(and(eq(aiModels.status, "pending"), eq(aiModels.proposedByEmail, user.email)));
    if ((mine?.n ?? 0) >= MAX_PENDING_PER_USER) {
      return NextResponse.json(
        {
          error: errText(
            req,
            `Vous avez déjà ${MAX_PENDING_PER_USER} propositions en attente. Patientez le temps qu'elles soient examinées.`,
            `You already have ${MAX_PENDING_PER_USER} proposals waiting. Hang on while they are reviewed.`,
          ),
        },
        { status: 429 },
      );
    }
  }

  const [created] = await db
    .insert(aiModels)
    .values({
      name,
      slug,
      status: canReview ? "approved" : "pending",
      proposedByEmail: canReview ? null : user.email,
      proposedByName: canReview ? null : user.name,
    })
    .returning();

  return NextResponse.json(
    { model: { id: created.id, name: created.name, slug: created.slug, status: created.status, promptCount: 0 } },
    { status: 201 },
  );
}
