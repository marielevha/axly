import { NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/seed";
import { getCurrentUser, getRequestLang } from "@/lib/server-user";
import { getMemberCatalog } from "@/lib/badge-engine";
import { NO_STORE } from "@/lib/studio";

export const dynamic = "force-dynamic";

/** GET /api/badges — badge collection of the signed-in member, with progress. */
export async function GET(req: Request) {
  await ensureSeeded();
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ badges: [] }, { headers: NO_STORE });
  const badges = await getMemberCatalog(user.email, getRequestLang(req));
  return NextResponse.json({ badges }, { headers: NO_STORE });
}
