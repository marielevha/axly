import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { badgeDefinitions } from "@/db/schema";
import { eq } from "drizzle-orm";
import { requireAdmin, bad } from "@/lib/studio";
import { loadStudioBadges, evaluateUsers } from "@/lib/badge-engine";
import { BADGE_STATUSES, listConditions } from "@/lib/badge-rules";

export const dynamic = "force-dynamic";

/**
 * POST { status } — draft | active | suspended | archived.
 * Activating a badge evaluates every member right away (eligible members get it now).
 * Suspended / archived badges stop being awarded; awards already earned are kept.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(req);
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { status?: string };
  const status = BADGE_STATUSES.find((s) => s === body.status);
  if (!status) return bad(auth.lang, "Statut invalide.", "Invalid status.");
  const [current] = await loadStudioBadges([id]);
  if (!current) return bad(auth.lang, "Badge introuvable.", "Badge not found.", 404);
  if (status === "active" && listConditions(current.tree).length === 0)
    return bad(auth.lang, "Ajoutez au moins une condition avant d'activer ce badge.", "Add at least one condition before activating this badge.");
  if (status === "draft" && current.awards > 0)
    return bad(auth.lang, "Un badge déjà attribué ne peut pas redevenir brouillon : suspendez-le.", "An awarded badge cannot go back to draft: suspend it instead.");

  await db.update(badgeDefinitions).set({ status, updatedAt: new Date() }).where(eq(badgeDefinitions.id, id));

  let awarded = 0;
  if (status === "active" && current.status !== "active") {
    const res = await evaluateUsers(null, { trigger: "activation", badgeIds: [id], lang: auth.lang });
    awarded = Array.from(res.values()).reduce((s, k) => s + k.length, 0);
  }
  const [badge] = await loadStudioBadges([id]);
  return NextResponse.json({ badge, awarded });
}
