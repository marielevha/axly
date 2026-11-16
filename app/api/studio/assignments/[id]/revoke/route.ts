import { NextResponse } from "next/server";
import { requireAdmin, bad } from "@/lib/studio";
import { revokeAssignment } from "@/lib/badge-engine";

export const dynamic = "force-dynamic";

/** POST { reason } — revoke an award (justification required, kept in the history). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(req);
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const b = (await req.json().catch(() => ({}))) as { reason?: string };
  const reason = (b.reason ?? "").trim().slice(0, 300);
  if (reason.length < 5) return bad(auth.lang, "Une justification (5 caractères minimum) est obligatoire.", "A justification (5+ characters) is required.");
  const ok = await revokeAssignment({ assignmentId: id, actor: auth.user.email, reason });
  if (!ok) return bad(auth.lang, "Attribution introuvable.", "Award not found.", 404);
  return NextResponse.json({ ok: true });
}
