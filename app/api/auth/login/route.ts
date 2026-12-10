import { NextResponse } from 'next/server';
import { isSameOrigin, publicUrl, requestOrigin } from '@/lib/request-origin';
import { authenticate, SESSION_AGE } from '@/lib/auth/internal';
import { signSession, SESSION_COOKIE } from '@/lib/auth/session';
export async function GET(req: Request) { return NextResponse.redirect(publicUrl('/login', req)); }
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'Origine refusée.' }, { status: 403 });
  if (Number(req.headers.get('content-length') ?? 0) > 8192) return NextResponse.json({ error: 'Requête trop volumineuse.' }, { status: 413 });
  let body;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 }); }
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!email || email.length > 254 || !password || password.length > 128) return NextResponse.json({ error: 'Identifiants invalides.' }, { status: 400 });
  const user = await authenticate(email, password);
  if (!user) return NextResponse.json({ error: 'Connexion refusée. Vérifiez vos identifiants ou réessayez dans 15 minutes.' }, { status: 401 });
  const response = NextResponse.json({ authenticated: true });
  response.cookies.set(SESSION_COOKIE, await signSession(user), { httpOnly: true, secure: requestOrigin(req).startsWith('https:'), sameSite: 'lax', path: '/', ...(body.remember === false ? {} : { maxAge: SESSION_AGE }) });
  return response;
}

