import { NextResponse } from 'next/server';
import { getIdentityPool } from '@/lib/db';
import { ensureInternalAuth } from '@/lib/auth/internal';
import { securityMailReady } from '@/lib/auth/security';
import { activeWorkspace } from '@/lib/workspace-context';
import { logger } from '@/lib/logger';

/**
 * Email verification gate (Community).
 *
 * Without a confirmed address a member can sign in, explore, copy and write
 * drafts, but cannot publish, comment, react, review or earn badges.
 *
 * Not enforced:
 * - in Teams workspaces (members join through an invitation sent by email);
 * - for moderators and administrators (trusted roles assigned by an admin);
 * - while transactional email is not configured: nobody could confirm, so the
 *   gate would lock every new member out (a warning is logged instead).
 */
export const EMAIL_UNVERIFIED = 'email_unverified';
const TRUSTED_ROLES = new Set(['Modérateur', 'Administrateur']);
let warnedMailUnavailable = false;

export function verificationEnforced(): boolean {
  if (activeWorkspace()) return false;
  if (securityMailReady()) return true;
  if (!warnedMailUnavailable) {
    warnedMailUnavailable = true;
    logger.warn('auth.email_verification_not_enforced', { reason: 'transactional email is not configured' });
  }
  return false;
}

/** Emails (lower-cased) of the given members who may perform public actions. */
export async function verifiedEmails(emails: string[]): Promise<Set<string>> {
  const wanted = [...new Set(emails.map(email => email.toLowerCase()))];
  if (!verificationEnforced()) return new Set(wanted);
  if (wanted.length === 0) return new Set();
  await ensureInternalAuth();
  const result = await getIdentityPool().query(
    `SELECT lower(u.email) AS email FROM internal_users u LEFT JOIN internal_user_security s ON s.user_id=u.id
     WHERE lower(u.email) = ANY($1::text[]) AND (s.email_verified_at IS NOT NULL OR u.role = ANY($2::text[]))`,
    [wanted, [...TRUSTED_ROLES]],
  );
  return new Set(result.rows.map(row => String(row.email)));
}

export async function isEmailVerified(email: string): Promise<boolean> {
  return (await verifiedEmails([email])).has(email.toLowerCase());
}

function message(req: Request): string {
  const french = /(?:^|;\s*)axly-lang=fr(?:;|$)/.test(req.headers.get('cookie') ?? '');
  return french
    ? 'Confirmez votre adresse e-mail pour publier, commenter, réagir ou évaluer. Renvoyez le lien depuis le bandeau ou les paramètres du compte.'
    : 'Confirm your email address to publish, comment, react or review. Resend the link from the banner or your account settings.';
}

/** 403 response when the member must confirm their address first, otherwise null. */
export async function requireVerifiedEmail(req: Request, email: string, action: string): Promise<Response | null> {
  if (await isEmailVerified(email)) return null;
  logger.info('auth.email_verification_required', { action, path: new URL(req.url).pathname });
  return NextResponse.json({ error: message(req), code: EMAIL_UNVERIFIED }, { status: 403 });
}
