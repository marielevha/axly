import { NextResponse } from 'next/server';
import { getAccess } from '@/lib/authz';
import { getDatabasePool } from '@/lib/db';
export async function GET(req: Request) {
  const me = await getAccess(req);
  if (me?.role !== 'Administrateur') return NextResponse.json({ error: 'Accès administrateur requis.' }, { status: 403 });
  const result = await getDatabasePool().query('SELECT id,email,name,role,created_at FROM internal_users ORDER BY created_at');
  return NextResponse.json({ users: result.rows, currentUserId: me.sub }, { headers: { 'cache-control': 'no-store' } });
}
export async function PATCH(req: Request) {
  const me = await getAccess(req);
  if (me?.role !== 'Administrateur') return NextResponse.json({ error: 'Accès administrateur requis.' }, { status: 403 });
  let body;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 }); }
  if (typeof body?.id !== 'string' || !['Contributeur', 'Modérateur', 'Administrateur'].includes(body?.role)) return NextResponse.json({ error: 'Rôle invalide.' }, { status: 400 });
  if (body.id === me.sub) return NextResponse.json({ error: 'Vous ne pouvez pas modifier votre propre rôle.' }, { status: 400 });
  const result = await getDatabasePool().query('UPDATE internal_users SET role=$1 WHERE id=$2 RETURNING id', [body.role, body.id]);
  if (!result.rows.length) return NextResponse.json({ error: 'Compte introuvable.' }, { status: 404 });
  return NextResponse.json({ updated: true });
}
