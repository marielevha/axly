import { NextResponse } from "next/server";
import { detachPromptReference } from '@/lib/trash';
import { db } from "@/lib/db";
import { aiModels, prompts, notifications } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { ensureSeeded } from "@/lib/seed";
import { ANY_MODEL, ensureAiModels } from "@/lib/ai-models";
import { getCurrentUser, getRole, roleAtLeast, errText, getRequestLang } from "@/lib/server-user";

export const dynamic = "force-dynamic";

/**
 * POST /api/ai-models/:id/review — moderators and admins.
 * Body: { action: "approve" | "reject", reason?: string }
 *  - approve: the model becomes visible to everyone
 *  - reject: prompts using it go back to "Any model", the proposal is removed
 * The proposer gets an in-app notification either way.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeeded();
  await ensureAiModels();
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, "Connexion requise.", "Sign in required.") }, { status: 401 });
  if (!roleAtLeast(await getRole(req), "Modérateur")) {
    return NextResponse.json({ error: errText(req, "Seuls les modérateurs et administrateurs peuvent valider les modèles.", "Only moderators and administrators can review models.") }, { status: 403 });
  }

  const { id } = await params;
  let body: { action?: string; reason?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: errText(req, "Requête invalide.", "Invalid request.") }, { status: 400 });
  }

  const [m] = await db
    .select()
    .from(aiModels)
    .where(and(eq(aiModels.id, id), eq(aiModels.status, "pending")))
    .limit(1);
  if (!m) {
    return NextResponse.json({ error: errText(req, "Proposition introuvable ou déjà traitée.", "Proposal not found or already handled.") }, { status: 404 });
  }

  const lang = getRequestLang(req);
  const reason = (body.reason ?? "").trim().slice(0, 200);

  if (body.action === "approve") {
    await db.update(aiModels).set({ status: "approved" }).where(eq(aiModels.id, id));
    if (m.proposedByEmail) {
      await db.insert(notifications).values({
        userEmail: m.proposedByEmail,
        type: "ai_model",
        title: lang === "fr" ? `✨ Votre modèle « ${m.name} » est validé !` : `✨ Your model "${m.name}" is approved!`,
        body: lang === "fr" ? "Il est maintenant visible par tout le monde dans le playground." : "It is now visible to everyone in the playground.",
      });
    }
    return NextResponse.json({ ok: true, status: "approved" });
  }

  if (body.action === "reject") {
    await detachPromptReference(req, 'ai_model', m.name, ANY_MODEL);
    await db.delete(aiModels).where(eq(aiModels.id, id));
    if (m.proposedByEmail) {
      await db.insert(notifications).values({
        userEmail: m.proposedByEmail,
        type: "ai_model",
        title: lang === "fr" ? `Votre modèle « ${m.name} » n'a pas été retenu` : `Your model "${m.name}" was not accepted`,
        body:
          (lang === "fr"
            ? "Les prompts concernés passent sur « Tous modèles » — vous pouvez les modifier."
            : "The related prompts moved to \"Any model\" — you can edit them.") +
          (reason ? (lang === "fr" ? ` Motif : ${reason}` : ` Reason: ${reason}`) : ""),
      });
    }
    return NextResponse.json({ ok: true, status: "rejected" });
  }

  return NextResponse.json({ error: errText(req, "Action invalide.", "Invalid action.") }, { status: 400 });
}
