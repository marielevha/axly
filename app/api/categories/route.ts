import { createCategoryProposal, CategoryProposalError } from '@/lib/category-proposals';
import { translate } from '@/lib/translations';
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sql } from "drizzle-orm";
import { ensureSeeded } from "@/lib/seed";
import { getCurrentUser, getRole, roleAtLeast, errText, getRequestLang } from "@/lib/server-user";

export const dynamic = "force-dynamic";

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
  if (!user) return NextResponse.json({ error: errText(req, "ai.models.sign.in.required") }, { status: 401 });
  const isAdmin = roleAtLeast(await getRole(req), "Modérateur");

  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ error: errText(req, "ai.models.invalid.request") }, { status: 400 }); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return NextResponse.json({ error: errText(req, "ai.models.invalid.request") }, { status: 400 });
  try {
    const category = await createCategoryProposal(body, user, isAdmin);
    return NextResponse.json({ category: { ...category, promptCount: 0 } }, { status: 201 });
  } catch (error) {
    if (!(error instanceof CategoryProposalError)) throw error;
    return NextResponse.json({ error: translate(getRequestLang(req), error.key, error.params) }, { status: error.status });
  }
}
