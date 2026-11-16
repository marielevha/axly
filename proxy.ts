import { NextResponse, type NextRequest } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth/session';
import { englishPagePath } from '@/lib/route-aliases';
export async function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const canonical = englishPagePath(path);
  if (canonical && ['GET', 'HEAD'].includes(req.method)) {
    const url = req.nextUrl.clone();
    url.pathname = canonical;
    return NextResponse.redirect(url, 308);
  }
  if (path === '/login' || path.startsWith('/api/auth/') || path.startsWith('/_next/') || ['/favicon.ico', '/editor-hook.js', '/digicraft-snapshot.js', '/axly-notif.svg'].includes(path)) return NextResponse.next();
  if (path.startsWith('/api/digicraft-authz')) return NextResponse.json({ error: 'Service externe désactivé.' }, { status: 403 });
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.get('origin') !== req.nextUrl.origin) return NextResponse.json({ error: 'Origine refusée.' }, { status: 403 });
  if (await getSessionFromRequest(req)) return NextResponse.next();
  if (path.startsWith('/api/')) return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
  return NextResponse.redirect(new URL('/login', req.url));
}
export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };

