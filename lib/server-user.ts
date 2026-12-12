import { translate, type MessageKey, type MessageParams } from "@/lib/translations";
import { and as _liveAnd } from 'drizzle-orm';
import { liveContent as _liveContent } from '@/lib/live-content';
import { getSessionFromRequest, type SessionPayload } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { profiles, favorites, notifications } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { getAccess } from "@/lib/authz";
import { activeWorkspace } from '@/lib/workspace-context';
import { DEFAULT_LANG } from '@/lib/language';
import { ensureBadgeCatalog, evaluateUsers } from "@/lib/badge-engine";
import { logger } from '@/lib/logger';

export interface CurrentUser {
  email: string;
  name: string;
}

/** Rôles internes de l'application, du moins au plus de privilèges. */
export const ROLE_ORDER = ["Contributeur", "Modérateur", "Administrateur"] as const;
export type AppRole = (typeof ROLE_ORDER)[number];

/**
 * Le rôle de l'utilisateur connecté enregistré dans les comptes internes.
 * Toute personne connectée sans rôle explicite est Contributeur par défaut.
 */
export async function getRole(req: Request): Promise<AppRole | null> {
  const workspace = activeWorkspace();
  if (workspace) return workspace.role === 'owner' || workspace.role === 'admin' ? 'Administrateur' : workspace.role === 'manager' ? 'Modérateur' : 'Contributeur';
  const access = await getAccess(req);
  if (!access) return null;
  const role = access.role;
  if ((ROLE_ORDER as readonly string[]).includes(role ?? "")) return role as AppRole;
  return "Contributeur";
}

/** True si `role` atteint au moins `minimum` dans la hiérarchie des rôles. */
export function roleAtLeast(role: AppRole | null, minimum: AppRole): boolean {
  if (!role) return false;
  return ROLE_ORDER.indexOf(role) >= ROLE_ORDER.indexOf(minimum);
}

/** Read the saved language preference; default to English. */
export function getRequestLang(req: Request): "fr" | "en" {
  const cookie = req.headers.get("cookie") ?? "";
  const m = cookie.match(/(?:^|;\s*)axly-lang=(fr|en)(?:;|$)/);
  return m ? (m[1] as "fr" | "en") : DEFAULT_LANG;
}

/** Bilingual API error message, resolved server-side from the visitor's language cookie. */
export function errText(req: Request, key: MessageKey, params?: MessageParams): string {
  return translate(getRequestLang(req), key, params);
}

export async function getCurrentUser(req: Request): Promise<CurrentUser | null> {
  const session: SessionPayload | null = await getSessionFromRequest(req);
  if (!session?.email) return null;
  return { email: session.email, name: session.name ?? session.email };
}

/** Ensure a profile row exists for a signed-in user; returns their profile. */
export async function ensureProfile(user: CurrentUser) {
  const existing = await db.select().from(profiles).where(eq(profiles.email, user.email)).limit(1);
  if (existing.length > 0) return existing[0];
  const palette = ["#EB6739", "#38BDF8", "#F4C430", "#A78BFA", "#2DD4BF", "#FB923C", "#F472B6"];
  const color = palette[Math.abs(hash(user.email)) % palette.length];
  const [row] = await db
    .insert(profiles)
    .values({ email: user.email, name: user.name, color })
    .returning();
  return row;
}

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}

/**
 * Evaluates every active Badge Studio badge for a member on a real event
 * (publication, review, comment, app opening…). New badges get an in-app
 * notification + email. Returns the keys newly earned.
 */
export async function refreshBadges(
  userEmail: string,
  opts?: { lang?: "fr" | "en"; promptId?: string | null; trigger?: string },
): Promise<string[]> {
  try {
    await ensureBadgeCatalog();
    const res = await evaluateUsers([userEmail], {
      trigger: opts?.trigger ?? "event",
      lang: opts?.lang ?? "fr",
      promptId: opts?.promptId ?? null,
    });
    return res.get(userEmail) ?? [];
  } catch (e) {
    logger.error("badges.evaluation_failed", { error: e });
    return [];
  }
}

/** Top 3 winner badge — evaluated right after a prompt reaches the Top 3 (its email is the Top 3 email). */
export async function maybeAwardTop3(userEmail: string, promptId: string): Promise<boolean> {
  try {
    await ensureBadgeCatalog();
    const res = await evaluateUsers([userEmail], {
      trigger: "top3",
      promptId,
      skipEmailKeys: ["top3_winner"],
    });
    return (res.get(userEmail) ?? []).includes("top3_winner");
  } catch (e) {
    logger.error("badges.top3_evaluation_failed", { error: e });
    return false;
  }
}

export async function countUnreadNotifications(userEmail: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(notifications)
    .where(_liveAnd(_liveContent('notifications'), and(eq(notifications.userEmail, userEmail), eq(notifications.isRead, false))));
  return row?.n ?? 0;
}

export async function getFavoriteIds(userEmail: string): Promise<Set<string>> {
  const rows = await db.select().from(favorites).where(_liveAnd(_liveContent('favorites'), eq(favorites.userEmail, userEmail)));
  return new Set(rows.map((f) => f.promptId));
}
