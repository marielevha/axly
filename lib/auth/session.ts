import { getIdentityPool as getDatabasePool } from '@/lib/db';
import { ensureInternalAuth, issueSession, tokenHash } from './internal';
import { sessionPolicy } from './session-policy';
export const SESSION_COOKIE = 'app_session';
export interface SessionPayload { sub: string; email: string | null; name: string | null; idToken?: string; iat?: number; chk?: number; expiresAt?: number }
export function previewUser(): SessionPayload | null { return null; }
export async function signSession(payload: SessionPayload, remember = false): Promise<string> { return issueSession(payload.sub, remember); }
export async function verifySession(token: string | undefined | null, touch = false): Promise<SessionPayload | null> {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  await ensureInternalAuth();
  const now = Date.now(), policy = sessionPolicy(), at = new Date(now).toISOString();
  const params = [tokenHash(token), at, new Date(now - policy.idle * 1000).toISOString(), new Date(now - policy.rememberedIdle * 1000).toISOString()];
  const valid = `s.token_hash=$1 AND s.expires_at > $2 AND s.last_activity_at > CASE WHEN s.remembered=1 THEN $4 ELSE $3 END AND COALESCE(state.status,'active')='active'`;
  // Reads (including polling and server rendering) never renew inactivity.
  const result = await getDatabasePool().query(`SELECT u.id AS sub,u.email,u.name,s.expires_at,s.last_activity_at,s.remembered FROM internal_sessions s
    JOIN internal_users u ON u.id=s.user_id LEFT JOIN internal_user_state state ON state.user_id=u.id
    WHERE ${valid}`, params);
  const row = result.rows[0];
  if (!row) return null;
  if (touch) {
    // Conditional UPDATE prevents a concurrent logout or idle expiry being revived.
    const updated = await getDatabasePool().query(`UPDATE internal_sessions SET last_activity_at=$2 WHERE token_hash IN (
      SELECT s.token_hash FROM internal_sessions s LEFT JOIN internal_user_state state ON state.user_id=s.user_id WHERE ${valid}
    ) RETURNING user_id`, params);
    if (!updated.rows.length) return null;
  }
  const idle = row.remembered === 1 ? policy.rememberedIdle : policy.idle;
  return {sub:row.sub,email:row.email,name:row.name,expiresAt:Math.min(Date.parse(row.expires_at),(touch ? now : Date.parse(row.last_activity_at)) + idle * 1000)};
}
export async function getSessionFromRequest(req: Request, touch = false): Promise<SessionPayload | null> {
  const token = (req.headers.get('cookie') ?? '').match(/(?:^|;\s*)app_session=([^;]+)/)?.[1];
  return verifySession(token, touch);
}

