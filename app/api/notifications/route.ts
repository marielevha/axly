import { and as _liveAnd } from 'drizzle-orm';
import { liveContent as _liveContent } from '@/lib/live-content';
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { notifications } from "@/db/schema";
import { and, desc, eq } from "drizzle-orm";
import { getCurrentUser, errText } from "@/lib/server-user";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ notifications: [] }, { headers: { "cache-control": "no-store" } });
  const rows = await db
    .select()
    .from(notifications)
    .where(_liveAnd(_liveContent('notifications'), eq(notifications.userEmail, user.email)))
    .orderBy(desc(notifications.createdAt))
    .limit(50);
  const ordered = rows;
  return NextResponse.json(
    {
      notifications: ordered.map((n) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        body: n.body,
        promptId: n.promptId,
        badgeId: n.badgeId ?? null,
        isRead: n.isRead,
        createdAt: n.createdAt.toISOString(),
      })),
    },
    { headers: { "cache-control": "no-store" } },
  );
}

export async function PATCH(req: Request) {
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, "Connexion requise.", "Sign in required.") }, { status: 401 });
  const b = (await req.json()) as { id?: string; all?: boolean };
  if (b.all) {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(_liveAnd(_liveContent('notifications'), eq(notifications.userEmail, user.email)));
    return NextResponse.json({ ok: true });
  }
  if (b.id) {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(_liveAnd(_liveContent('notifications'), and(eq(notifications.id, b.id), eq(notifications.userEmail, user.email))));
  }
  return NextResponse.json({ ok: true });
}
