import { publicIdentityJson } from '@/lib/public-identity';
import { ensureSeeded } from "@/lib/seed";
import { getRandomPrompt } from "@/lib/queries";
import { getCurrentUser, errText } from "@/lib/server-user";

export const dynamic = "force-dynamic";

/** Prompt Roulette â€” one random prompt visible to the current user. */
export async function GET(req: Request) {
  await ensureSeeded();
  const user = await getCurrentUser(req);
  const prompt = await getRandomPrompt(user?.email ?? null);
  if (!prompt) {
    return publicIdentityJson(req,
      { error: errText(req, "prompts.random.no.gems.to.unearth.yet") },
      { status: 404 },
    );
  }
  return publicIdentityJson(req,
    { prompt },
    { headers: { "cache-control": "no-store" } },
  );
}
