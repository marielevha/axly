import { NextResponse } from 'next/server';
import { mailAdmin, MailAdminError } from '@/lib/mail-admin';
import { EnvironmentError, validateEnvironmentChanges } from '@/lib/admin-environment';
import { readEnvironmentFile, writeEnvironmentFile } from '@/lib/admin-environment-file';
import { getRequestLang } from '@/lib/server-user';
import { isSameOrigin } from '@/lib/request-origin';
import { readMailJson, MailRequestError } from '@/lib/mail-http';
import { getIdentityPool } from '@/lib/db';
import { verifyPassword, tokenHash } from '@/lib/auth/internal';
import { randomUUID } from 'node:crypto';

export const dynamic = 'force-dynamic';
const headers = { 'cache-control': 'private, no-store', vary: 'Cookie' };
function failure(req: Request, error: unknown) {
  const status = error instanceof MailAdminError || error instanceof EnvironmentError || error instanceof MailRequestError ? error.status : 503;
  const code = error instanceof EnvironmentError ? error.code : status === 401 ? 'authentication' : status === 403 ? 'forbidden' : 'unavailable';
  const messages: Record<string, [string, string]> = {
    authentication: ['Connexion requise.', 'Sign-in required.'], forbidden: ['Accès administrateur global ou origine refusée.', 'Global administrator access required or origin refused.'],
    invalid: ['Une valeur est invalide ou ce réglage est protégé.', 'A value is invalid or this setting is protected.'],
    password: ['Mot de passe administrateur incorrect.', 'Incorrect administrator password.'],
    exists: ['Cette variable existe déjà. Modifiez-la dans la liste.', 'This variable already exists. Edit it in the list.'],
    conflict: ['La configuration a changé ou une sauvegarde est en cours. Actualisez avant de réessayer.', 'Configuration changed or another save is in progress. Refresh before trying again.'],
    readonly: ['Enregistrement impossible. Vérifiez les droits du fichier .env et de son dossier. Un montage Docker en lecture seule doit être adapté.', 'Unable to save. Check permissions for .env and its directory. A read-only Docker mount must be adjusted.'],
    limited: ['Trop de tentatives. Réessayez dans quinze minutes.', 'Too many attempts. Try again in fifteen minutes.'],
    unavailable: ['Configuration indisponible. Réessayez.', 'Configuration unavailable. Try again.'],
  };
  return NextResponse.json({ error: (messages[code] ?? messages.unavailable)[getRequestLang(req) === 'fr' ? 0 : 1] }, { status, headers });
}
export async function GET(req: Request) {
  try {
    await mailAdmin(req);
    return NextResponse.json(await readEnvironmentFile(), { headers });
  } catch (error) { return failure(req, error); }
}
async function save(req: Request, create: boolean) {
  try {
    const admin = await mailAdmin(req);
    if (!isSameOrigin(req)) throw new EnvironmentError('forbidden', 403);
    const body = await readMailJson(req, 32768);
    if (typeof body.password !== 'string' || body.password.length > 128 || !body.password || typeof body.revision !== 'string' || !/^[a-f0-9]{64}$/.test(body.revision)) throw new EnvironmentError('invalid');
    const changes = validateEnvironmentChanges(body.changes);
    if (create && Object.keys(changes).length !== 1) throw new EnvironmentError('invalid');
    const pool = getIdentityPool(), now = new Date().toISOString();
    const limit = await pool.query(`INSERT INTO internal_auth_limits (key_hash,attempts,window_end) VALUES ($1,1,$2)
      ON CONFLICT(key_hash) DO UPDATE SET attempts=CASE WHEN internal_auth_limits.window_end<$3 THEN 1 ELSE internal_auth_limits.attempts+1 END,
      window_end=CASE WHEN internal_auth_limits.window_end<$3 THEN $2 ELSE internal_auth_limits.window_end END RETURNING attempts`,
    [tokenHash(`environment:${admin.sub}`), new Date(Date.now() + 900000).toISOString(), now]);
    if (Number(limit.rows[0]?.attempts) > 5) throw new EnvironmentError('limited', 429);
    const actor = (await pool.query('SELECT password_hash FROM internal_users WHERE id=$1', [admin.sub])).rows[0];
    if (!actor || !await verifyPassword(body.password, actor.password_hash)) throw new EnvironmentError('password', 403);
    await pool.query('INSERT INTO internal_account_events (id,actor_email,target_email,action,detail,created_at) VALUES ($1,$2,$2,$3,$4,$5)',
      [randomUUID(), admin.email, create ? 'environment-create-requested' : 'environment-update-requested', Object.keys(changes).sort().join(', '), now]);
    const result = await writeEnvironmentFile(changes, body.revision, undefined, create);
    return NextResponse.json(result, { headers, status: create ? 201 : 200 });
  } catch (error) { return failure(req, error); }
}
export async function PATCH(req: Request) { return save(req, false); }
export async function POST(req: Request) { return save(req, true); }
