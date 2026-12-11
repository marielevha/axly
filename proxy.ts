import { NextResponse, type NextRequest } from 'next/server';
import { isSameOrigin, publicUrl } from '@/lib/request-origin';
import { getSessionFromRequest } from '@/lib/auth/session';
import { englishPagePath } from '@/lib/route-aliases';
import { communityOnlyEnabled, isExtendedFeaturePath } from '@/lib/app-features';
export async function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  if ((path === '/api/mail/webhook' || path === '/api/mail/unsubscribe') && req.method === 'POST') return NextResponse.next();
  if (path === '/mail/unsubscribe' && ['GET','HEAD'].includes(req.method)) return NextResponse.next();
  // MCP is anonymous/read-only and validates Origin in its own transport handler.
  if (path === '/api/mcp' || path === '/api/mcp/personal' || path.startsWith('/api/oauth/') || path.startsWith('/.well-known/oauth-')) return NextResponse.next();
  if (communityOnlyEnabled() && isExtendedFeaturePath(englishPagePath(path) ?? path)) {
    return path.startsWith('/api/')
      ? NextResponse.json({ error: 'Fonctionnalité indisponible en mode Community.' }, { status: 404 })
      : NextResponse.redirect(publicUrl('/', req));
  }
  if (path === '/api/billing/webhook' && req.method === 'POST') return NextResponse.next();
  if (/^\/api\/support\/webhooks\/[a-z]+$/.test(path) && req.method === 'POST') return NextResponse.next();
  const canonical = englishPagePath(path);
  if (canonical && ['GET', 'HEAD'].includes(req.method)) {
    return NextResponse.redirect(publicUrl(canonical + req.nextUrl.search, req), 308);
  }
  if (['/login','/register','/forgot-password','/reset-password','/verify-email','/unavailable'].includes(path) || path.startsWith('/api/auth/') || path.startsWith('/_next/') || ['/favicon.ico', '/axly-notif.svg'].includes(path)) return NextResponse.next();
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !isSameOrigin(req)) return NextResponse.json({ error: 'Origine refusée.' }, { status: 403 });
  if ((['GET', 'HEAD'].includes(req.method) && ['/support', '/support/thanks', '/api/support', '/api/support/receipt'].includes(path)) || (req.method === 'POST' && ['/api/support/checkout', '/api/support/capture'].includes(path))) return NextResponse.next();
  const publicPage = /^\/(?:explore(?:\/[^/]+)?|leaderboard|community|prompts\/[0-9a-f-]{36})?\/?$/i.test(path);
  const publicApi = /^\/api\/(?:me|stats|community|categories|ai-models|top|prompts(?:\/(?:random|[0-9a-f-]{36}(?:\/(?:comments|reviews))?))?)$/i.test(path);
  if (['GET','HEAD'].includes(req.method) && (publicPage || publicApi || path === '/api/community/catalog' || /^\/api\/prompts\/[0-9a-f-]{36}\/reuse$/i.test(path) || path.startsWith('/invite/') || path.startsWith('/api/invitations/'))) return NextResponse.next();
  try { if (await getSessionFromRequest(req)) return NextResponse.next(); }
  catch {
    if (path.startsWith('/api/')) return NextResponse.json({error:'Le service est temporairement indisponible. Réessayez dans un instant.'},{status:503,headers:{'cache-control':'no-store','retry-after':'5'}});
    const unavailable = new URL('/unavailable',req.url);
    return NextResponse.rewrite(unavailable,{status:503,headers:{'cache-control':'no-store','retry-after':'5'}});
  }
  if (path.startsWith('/api/')) return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
  const login = publicUrl('/login', req);
  login.searchParams.set('next', req.nextUrl.pathname + req.nextUrl.search);
  return NextResponse.redirect(login);
}
export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };

