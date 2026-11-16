import { db } from "@/lib/db";
import { badgeDesigns } from "@/db/schema";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

/** GET /api/badge-image/[id] — uploaded badge artwork, served inert (no scripts, no external loads). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const [row] = await db.select({ data: badgeDesigns.imageData }).from(badgeDesigns).where(eq(badgeDesigns.badgeId, id)).limit(1);
  const m = row?.data ? /^data:(image\/(?:png|svg\+xml));base64,(.+)$/.exec(row.data) : null;
  if (!m) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(m[2], "base64"), {
    headers: {
      "Content-Type": m[1],
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=86400",
    },
  });
}
