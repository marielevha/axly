import { randomBytes } from 'node:crypto';
import { getIdentityPool } from '@/lib/db';
import { tokenHash } from '@/lib/auth/internal';
import { ensureMailSchema } from '@/lib/mail-schema';
export type MailChannel = 'community' | 'teams';
export async function mailPreferences(userId: string) {
  await ensureMailSchema();
  const r = await getIdentityPool().query('SELECT community,teams FROM internal_mail_preferences WHERE user_id=$1', [userId]);
  const row = r.rows[0];
  return row ? { community: Boolean(row.community), teams: Boolean(row.teams) } : { community: true, teams: true };
}
export async function updateMailPreferences(userId: string, community: boolean, teams: boolean) {
  await ensureMailSchema();
  await getIdentityPool().query('INSERT INTO internal_mail_preferences (user_id,community,teams,updated_at) VALUES ($1,$2,$3,$4) ON CONFLICT(user_id) DO UPDATE SET community=excluded.community,teams=excluded.teams,updated_at=excluded.updated_at', [userId, community ? 1 : 0, teams ? 1 : 0, new Date().toISOString()]);
}
export async function unsubscribeToken(userId: string, channel: MailChannel) {
  const token = randomBytes(32).toString('base64url');
  await getIdentityPool().query('DELETE FROM internal_mail_unsubscribe WHERE expires_at<$1', [new Date().toISOString()]);
  await getIdentityPool().query('INSERT INTO internal_mail_unsubscribe (token_hash,user_id,channel,expires_at) VALUES ($1,$2,$3,$4)', [tokenHash(token), userId, channel, new Date(Date.now() + 180 * 86400000).toISOString()]);
  return token;
}
export async function unsubscribeMail(value: unknown) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value)) return false;
  await ensureMailSchema();
  const r = await getIdentityPool().query('SELECT user_id,channel FROM internal_mail_unsubscribe WHERE token_hash=$1 AND expires_at>$2', [tokenHash(value), new Date().toISOString()]);
  if (!r.rows[0]) return false;
  await getIdentityPool().query(`INSERT INTO internal_mail_preferences (user_id,community,teams,updated_at) VALUES ($1,CASE WHEN $2='community' THEN 0 ELSE 1 END,CASE WHEN $2='teams' THEN 0 ELSE 1 END,$3)
    ON CONFLICT(user_id) DO UPDATE SET community=CASE WHEN $2='community' THEN 0 ELSE internal_mail_preferences.community END,
    teams=CASE WHEN $2='teams' THEN 0 ELSE internal_mail_preferences.teams END,updated_at=excluded.updated_at`, [r.rows[0].user_id, r.rows[0].channel, new Date().toISOString()]);
  return true;
}
