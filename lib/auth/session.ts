import { getIdentityPool as getDatabasePool } from '@/lib/db';
import { ensureInternalAuth, issueSession, tokenHash } from './internal';
export const SESSION_COOKIE = 'app_session';
export interface SessionPayload { sub: string; email: string | null; name: string | null; idToken?: string; iat?: number; chk?: number }
export function previewUser(): SessionPayload | null { return null; }
export async function signSession(payload: SessionPayload): Promise<string> { return issueSession(payload.sub); }
export async function verifySession(token: string | undefined | null): Promise<SessionPayload | null> {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  await ensureInternalAuth();
  const result = await getDatabasePool().query(`SELECT u.id AS sub,u.email,u.name FROM internal_sessions s
    JOIN internal_users u ON u.id=s.user_id LEFT JOIN internal_user_state state ON state.user_id=u.id
    WHERE s.token_hash=$1 AND s.expires_at > $2 AND COALESCE(state.status,'active')='active'`, [tokenHash(token), new Date().toISOString()]);
  return result.rows[0] ?? null;
}
export async function getSessionFromRequest(req: Request): Promise<SessionPayload | null> {
  const token = (req.headers.get('cookie') ?? '').match(/(?:^|;\s*)app_session=([^;]+)/)?.[1];
  return verifySession(token);
}

