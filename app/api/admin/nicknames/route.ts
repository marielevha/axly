import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { mailAdmin, MailAdminError } from '@/lib/mail-admin';
import { getIdentityPool } from '@/lib/db';
import { errText } from '@/lib/server-user';
import { isSameOrigin } from '@/lib/request-origin';
import { validNickname } from '@/lib/nicknames';

export const dynamic = 'force-dynamic';
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'cache-control': 'private, no-store', vary: 'Cookie' } });
function failure(req: Request, error: unknown) {
  if (error instanceof MailAdminError) return reply({ error: errText(req, error.status === 401 ? 'errors.authentication' : 'errors.forbidden') }, error.status);
  const value = error as { code?: string; constraint?: string; message?: string };
  if (value.constraint === 'reserved_nickname_in_use' || value.message?.includes('Nickname already in use')) return reply({ error: errText(req, 'ReservedNicknames.in.use') }, 409);
  if (value.code === '23505' || value.message?.includes('UNIQUE constraint failed')) return reply({ error: errText(req, 'ReservedNicknames.exists') }, 409);
  return reply({ error: errText(req, 'errors.unavailable') }, 503);
}
export async function GET(req: Request) {
  try {
    await mailAdmin(req);
    const result = await getIdentityPool().query('SELECT id,nickname,is_system,created_at FROM reserved_nicknames ORDER BY lower(nickname)');
    return reply({ items: result.rows });
  } catch (error) { return failure(req, error); }
}
async function mutate(req: Request, remove: boolean) {
  try {
    const admin = await mailAdmin(req);
    if (!isSameOrigin(req)) return reply({ error: errText(req, 'errors.forbidden') }, 403);
    let body: Record<string, unknown>;
    try {
      const parsed: unknown = await req.json();
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
      body = parsed as Record<string, unknown>;
    } catch { return reply({ error: errText(req, 'ai.models.invalid.request') }, 400); }
    if (!remove && (!validNickname(body.nickname) || !body.nickname.trim())) return reply({ error: errText(req, 'SettingsView.nickname.validation') }, 400);
    if (remove && (typeof body.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.id))) return reply({ error: errText(req, 'ai.models.invalid.request') }, 400);
    const client = await getIdentityPool().connect();
    try {
      await client.query('BEGIN');
      let nickname: string;
      if (remove) {
        const deleted = await client.query('DELETE FROM reserved_nicknames WHERE id=$1 AND is_system=false RETURNING nickname', [body.id]);
        if (!deleted.rows.length) {
          await client.query('ROLLBACK');
          return reply({ error: errText(req, 'ReservedNicknames.protected') }, 409);
        }
        nickname = deleted.rows[0].nickname;
      } else {
        nickname = (body.nickname as string).trim();
        await client.query('INSERT INTO reserved_nicknames(nickname,created_by) VALUES ($1,$2)', [nickname, admin.email]);
      }
      await client.query('INSERT INTO internal_account_events(id,actor_email,target_email,action,detail,created_at) VALUES ($1,$2,$2,$3,$4,$5)', [randomUUID(), admin.email, remove ? 'nickname-unreserved' : 'nickname-reserved', nickname, new Date().toISOString()]);
      await client.query('COMMIT');
      return reply({ ok: true }, remove ? 200 : 201);
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  } catch (error) { return failure(req, error); }
}
export async function POST(req: Request) { return mutate(req, false); }
export async function DELETE(req: Request) { return mutate(req, true); }
