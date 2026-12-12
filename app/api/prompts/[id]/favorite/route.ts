import { and as _liveAnd } from 'drizzle-orm';
import { liveContent as _liveContent } from '@/lib/live-content';
import { promptAccessResponse } from '@/lib/prompt-access';
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { favorites, activities } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { getCurrentUser, errText } from "@/lib/server-user";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  const accessDenied = await promptAccessResponse(req, id);
  if (accessDenied) return accessDenied;
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, "Connectez-vous pour enregistrer des favoris.", "Sign in to save favorites.") }, { status: 401 });

  const existing = await db
    .select()
    .from(favorites)
    .where(_liveAnd(_liveContent('favorites'), and(eq(favorites.promptId, id), eq(favorites.userEmail, user.email))))
    .limit(1);

  if (existing.length > 0) {
    await db.delete(favorites).where(_liveAnd(_liveContent('favorites'), and(eq(favorites.promptId, id), eq(favorites.userEmail, user.email))));
    return NextResponse.json({ ok: true, isFavorite: false });
  }
  await db.insert(favorites).values({ promptId: id, userEmail: user.email });
  await db.insert(activities).values({
    type: "favorite",
    actorEmail: user.email,
    actorName: user.name,
    promptId: id,
    promptTitle: "",
    detail: "saved a prompt to favorites",
  });
  return NextResponse.json({ ok: true, isFavorite: true });
}
