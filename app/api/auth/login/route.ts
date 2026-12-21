import { NextResponse } from 'next/server';
import { isSameOrigin, publicUrl, requestOrigin } from '@/lib/request-origin';
import { authenticate } from '@/lib/auth/internal';
import { sessionPolicy } from '@/lib/auth/session-policy';
import { signSession, SESSION_COOKIE } from '@/lib/auth/session';
import { createHash } from 'node:crypto';
import { logger, requestFields } from '@/lib/logger';
// Pseudonymous account reference for security logs: never the address itself.
const emailRef = (email: string) => createHash('sha256').update(email).digest('hex').slice(0, 16);
export async function GET(req: Request) { return NextResponse.redirect(publicUrl('/login', req)); }
export async function POST(req: Request) {
  if (!isSameOrigin(req)) { logger.warn('security.origin_rejected', requestFields(req)); return NextResponse.json({ error: 'Origine refusée.' }, { status: 403 }); }
  if (Number(req.headers.get('content-length') ?? 0) > 8192) return NextResponse.json({ error: 'Requête trop volumineuse.' }, { status: 413 });
  let body;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 }); }
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!email || email.length > 254 || !password || password.length > 128) return NextResponse.json({ error: 'Identifiants invalides.' }, { status: 400 });
  const user = await authenticate(email, password);
  if (!user) { logger.warn('auth.login_failed', { ...requestFields(req), emailRef: emailRef(email) }); return NextResponse.json({ error: 'Connexion refusée. Vérifiez vos identifiants ou réessayez dans 15 minutes.' }, { status: 401 }); }
  logger.info('auth.login_succeeded', { ...requestFields(req), userId: user.sub, remember: body.remember === true });
  const response = NextResponse.json({ authenticated: true });
  const remember = body.remember === true;
  response.cookies.set(SESSION_COOKIE, await signSession(user, remember), { httpOnly: true, secure: requestOrigin(req).startsWith('https:'), sameSite: 'lax', path: '/', ...(remember ? { maxAge: sessionPolicy().absolute } : {}) });
  return response;
}

