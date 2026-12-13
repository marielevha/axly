import { publicIdentityJson } from '@/lib/public-identity';
import { ensureSeeded } from "@/lib/seed";
import { getTopPrompts, getCategoriesWithCounts } from "@/lib/queries";
import { getCurrentUser } from "@/lib/server-user";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  await ensureSeeded();
  const user = await getCurrentUser(req);
  const url = new URL(req.url);
  const scope = (url.searchParams.get("scope") ?? "all") as "all" | "month" | "copies";
  const category = url.searchParams.get("category");
  const limit = Number(url.searchParams.get("limit") ?? 10);

  const [top, categories] = await Promise.all([
    getTopPrompts(scope, category && category !== "all" ? category : null, user?.email ?? null, limit),
    getCategoriesWithCounts(),
  ]);

  return publicIdentityJson(req,
    {
      top: top.map((p, i) => ({ rank: i + 1, prompt: p })),
      categories,
      globalAvg: top.length > 0 ? null : null,
    },
    { headers: { "cache-control": "no-store" } },
  );
}
