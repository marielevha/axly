import { NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/seed";
import { getRandomPrompt } from "@/lib/queries";
import { getCurrentUser, errText } from "@/lib/server-user";

export const dynamic = "force-dynamic";

/** Prompt Roulette — one random prompt visible to the current user. */
export async function GET(req: Request) {
  await ensureSeeded();
  const user = await getCurrentUser(req);
  const prompt = await getRandomPrompt(user?.email ?? null);
  if (!prompt) {
    return NextResponse.json(
      { error: errText(req, "Aucune pépite à dénicher pour l'instant.", "No gems to unearth yet.") },
      { status: 404 },
    );
  }
  return NextResponse.json(
    { prompt },
    { headers: { "cache-control": "no-store" } },
  );
}
