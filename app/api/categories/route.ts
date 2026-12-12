import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { categories } from "@/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { ensureSeeded } from "@/lib/seed";
import { getCurrentUser, getRole, roleAtLeast, errText } from "@/lib/server-user";

export const dynamic = "force-dynamic";

/** Max proposals a single member can have waiting at the same time. */
const MAX_PENDING_PER_USER = 3;

function slugify(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "categorie";
}

/**
 * GET /api/categories
 *  - default: approved categories + the viewer's own pending proposals
 *  - ?scope=manage (moderators + admins): approved + every pending proposal with its proposer
 */
export async function GET(req: Request) {
  await ensureSeeded();
  const user = await getCurrentUser(req);
  const manage = new URL(req.url).searchParams.get("scope") === "manage";
  const isAdmin = user ? roleAtLeast(await getRole(req), "Modérateur") : false;
  const viewer = user?.email ?? "";

  const rows = await db.execute<{
    id: string;
    name: string;
    slug: string;
    description: string;
    icon: string;
    status: string;
    proposed_by_email: string | null;
    proposed_by_name: string | null;
    created_at: string;
    prompt_count: number;
  }>(sql`
    SELECT c.id, c.name, c.slug, c.description, c.icon, c.status,
      c.proposed_by_email, c.proposed_by_name, c.created_at,
      (SELECT count(*)::int FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p WHERE p.category_id = c.id AND p.status = 'published') AS prompt_count
    FROM categories c
    WHERE c.status = 'approved'
       OR (c.status = 'pending' AND (${manage && isAdmin} OR c.proposed_by_email = ${viewer}))
    ORDER BY c.name
  `);

  return NextResponse.json(
    {
      categories: rows.rows.map((r) => ({
        id: r.id,
        name: r.name,
        slug: r.slug,
        description: r.description,
        icon: r.icon,
        status: r.status === "pending" ? "pending" : "approved",
        promptCount: r.prompt_count,
        proposedByName: r.proposed_by_name,
        proposedByEmail: manage && isAdmin ? r.proposed_by_email : undefined,
        createdAt: r.created_at,
      })),
    },
    { headers: { "cache-control": "no-store" } },
  );
}

/**
 * POST /api/categories
 *  - moderators + admins: create an approved category right away
 *  - members: propose a category (pending until an admin validates it)
 */
export async function POST(req: Request) {
  await ensureSeeded();
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, "Connexion requise.", "Sign in required.") }, { status: 401 });
  const isAdmin = roleAtLeast(await getRole(req), "Modérateur");

  let body: { name?: string; description?: string };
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
  const slug = slugify(name);
  const description = (body.description ?? "").trim().slice(0, 200);

  const [existing] = await db
    .select({ id: categories.id, status: categories.status, name: categories.name })
    .from(categories)
    .where(eq(categories.slug, slug))
    .limit(1);
  if (existing) {
    const msg =
      existing.status === "pending"
        ? errText(req, `« ${existing.name} » a déjà été proposée et attend sa validation.`, `"${existing.name}" has already been proposed and is awaiting validation.`)
        : errText(req, `La catégorie « ${existing.name} » existe déjà — choisissez-la dans la liste.`, `The category "${existing.name}" already exists — pick it from the list.`);
    return NextResponse.json({ error: msg }, { status: 409 });
  }

  if (!isAdmin) {
    const [mine] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(categories)
      .where(and(eq(categories.status, "pending"), eq(categories.proposedByEmail, user.email)));
    if ((mine?.n ?? 0) >= MAX_PENDING_PER_USER) {
      return NextResponse.json(
        {
          error: errText(
            req,
            `Vous avez déjà ${MAX_PENDING_PER_USER} propositions en attente. Patientez le temps qu'un administrateur les examine.`,
            `You already have ${MAX_PENDING_PER_USER} proposals waiting. Hang on while an administrator reviews them.`,
          ),
        },
        { status: 429 },
      );
    }
  }

  const [created] = await db
    .insert(categories)
    .values({
      name,
      slug,
      description,
      icon: "Sparkles",
      status: isAdmin ? "approved" : "pending",
      proposedByEmail: isAdmin ? null : user.email,
      proposedByName: isAdmin ? null : user.name,
    })
    .returning();

  return NextResponse.json(
    {
      category: {
        id: created.id,
        name: created.name,
        slug: created.slug,
        description: created.description,
        icon: created.icon,
        status: created.status,
        promptCount: 0,
      },
    },
    { status: 201 },
  );
}
