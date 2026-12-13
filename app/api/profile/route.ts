import { NextResponse } from "next/server";
import { getIdentityPool } from "@/lib/db";
import { getCurrentUser, errText } from "@/lib/server-user";
import { isSameOrigin } from "@/lib/request-origin";
import { validNickname } from '@/lib/nicknames';
import { nicknameAvailable, nicknameConflict } from '@/lib/nickname-availability';

export const dynamic = "force-dynamic";

export async function PATCH(req: Request) {
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, "ai.models.sign.in.required") }, { status: 401 });
  if (!isSameOrigin(req)) return NextResponse.json({ error: errText(req, "ai.models.invalid.request") }, { status: 403 });
  let body: Record<string, unknown>;
  try {
    const value: unknown = await req.json();
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    body = value as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: errText(req, "ai.models.invalid.request") }, { status: 400 });
  }
  if (body.name !== undefined && (typeof body.name !== 'string' || body.name.trim().length < 2 || body.name.trim().length > 80)) {
    return NextResponse.json({ error: errText(req, "SettingsView.name.validation") }, { status: 400 });
  }
  if (['team', 'title'].some(key => body[key] !== undefined && typeof body[key] !== 'string')) {
    return NextResponse.json({ error: errText(req, "ai.models.invalid.request") }, { status: 400 });
  }
  if (body.nickname !== undefined && !validNickname(body.nickname)) {
    return NextResponse.json({ error: errText(req, "SettingsView.nickname.validation") }, { status: 400 });
  }
  if (typeof body.nickname === 'string' && !await nicknameAvailable(body.nickname, user.email)) {
    return NextResponse.json({ error: errText(req, 'SettingsView.nickname.taken') }, { status: 409 });
  }
  // Personal identity belongs to the shared account, including inside a workspace.
  if (body.hideIdentity !== undefined && typeof body.hideIdentity !== 'boolean') {
    return NextResponse.json({ error: errText(req, "ai.models.invalid.request") }, { status: 400 });
  }
  const client = await getIdentityPool().connect();
  try {
    await client.query('BEGIN');
    await client.query('INSERT INTO profiles (email,name) VALUES ($1,$2) ON CONFLICT(email) DO NOTHING', [user.email, user.name]);
    if (typeof body.hideIdentity === 'boolean') {
      await client.query('UPDATE profiles SET hide_identity=$1,updated_at=now() WHERE email=$2', [body.hideIdentity, user.email]);
    }
    if (typeof body.nickname === 'string') {
      await client.query('UPDATE profiles SET nickname=$1,updated_at=now() WHERE email=$2', [body.nickname.trim() || null, user.email]);
    }
    if (typeof body.name === 'string') {
      const name = body.name.trim();
      await client.query('UPDATE internal_users SET name=$1,updated_at=now() WHERE email=$2', [name, user.email]);
      await client.query('UPDATE profiles SET name=$1,updated_at=now() WHERE email=$2', [name, user.email]);
    }
    for (const key of ['team', 'title'] as const) {
      if (typeof body[key] === 'string') {
        const query = key === 'team'
          ? 'UPDATE profiles SET team=$1,updated_at=now() WHERE email=$2'
          : 'UPDATE profiles SET title=$1,updated_at=now() WHERE email=$2';
        await client.query(query, [body[key].trim().slice(0, key === 'team' ? 40 : 60), user.email]);
      }
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    if (nicknameConflict(error)) return NextResponse.json({ error: errText(req, 'SettingsView.nickname.taken') }, { status: 409 });
    throw error;
  } finally {
    client.release();
  }
  return NextResponse.json({ ok: true });
}
