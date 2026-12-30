import { NextResponse, type NextRequest } from 'next/server';
import { translate, type MessageKey } from '@/lib/translations';
import { mcpLanguage } from '@/lib/mcp-localization';
import { isSameOrigin, publicUrl } from '@/lib/request-origin';
import { getSessionFromRequest } from '@/lib/auth/session';
import { englishPagePath } from '@/lib/route-aliases';
import { communityOnlyEnabled, isExtendedFeaturePath, supportEnabled, isSupportFeaturePath } from '@/lib/app-features';
import { logger, newRequestId, requestFields, REQUEST_ID_HEADER } from '@/lib/logger';
import { isKnownPrivatePage, isPublicPage, localizedPublicPath, LOCALE_HEADER, splitPublicLocale } from '@/lib/public-routes';
// Every request gets an id, forwarded to route handlers and returned to the client
// (and thus to the Caddy access log) to correlate application and HTTP logs.
export async function proxy(req: NextRequest) {
  const requestId = newRequestId();
  const headers = new Headers(req.headers);
  headers.set(REQUEST_ID_HEADER, requestId);
  const response = await route(req, headers);
  response.headers.set(REQUEST_ID_HEADER, requestId);
  return response;
}
async function route(req: NextRequest, headers: Headers): Promise<NextResponse> {
  const language = mcpLanguage(req);
  const localizedError = (key: MessageKey, status: number, extraHeaders: Record<string, string> = {}) =>
    NextResponse.json({ error: translate(language, key) }, { status, headers: { 'content-language': language, 'cache-control': 'no-store', ...extraHeaders } });
  const localized = splitPublicLocale(req.nextUrl.pathname);
  // Derive locale from the URL, never a client-supplied header.
  headers.delete(LOCALE_HEADER);
  if (localized.lang) headers.set(LOCALE_HEADER, localized.lang);
  const pass = () => {
    const response = NextResponse.next({ request: { headers } });
    if (localized.lang && req.cookies.get('axly-lang')?.value !== localized.lang) response.cookies.set('axly-lang', localized.lang, { path: '/', maxAge: 31536000, sameSite: 'lax' });
    return response;
  };
  const context = () => requestFields({ headers, method: req.method, url: req.url });
  const path = localized.path;
  if (['GET','HEAD'].includes(req.method)) {
    if (localized.lang && isKnownPrivatePage(path)) return NextResponse.redirect(publicUrl(path + req.nextUrl.search, req), 308);
    if (path === '/robots.txt' || path === '/sitemap.xml' || /^\/sitemaps\/(?:pages|prompts-[1-9]\d*|categories-[1-9]\d*)\.xml$/.test(path)) return pass();
    if (isPublicPage(path)) {
      if (!localized.lang) return NextResponse.redirect(publicUrl(localizedPublicPath(path, 'en') + req.nextUrl.search, req), 308);
      return pass();
    }
  }
  if ((['/product','/pricing','/terms','/privacy','/refunds'].includes(path) || /^\/product\/(?:library|collections|members)-(?:fr|en)(?:-dark)?\.jpg$/.test(path)) && ['GET','HEAD'].includes(req.method)) return pass();
  // Signed payment events must still reconcile existing transactions when the UI is hidden.
  if (/^\/api\/support\/webhooks\/[a-z]+$/.test(path) && req.method === 'POST') return pass();
  if (!supportEnabled() && isSupportFeaturePath(englishPagePath(path) ?? path)) return new NextResponse(null,{status:404});
  if (path === '/api/billing/paddle/webhook' && req.method === 'POST') return pass();
  if (path === '/api/billing/creem/webhook' && req.method === 'POST') return pass();
  if (['/paddle-checkout', '/api/billing/paddle/config'].includes(path) && ['GET','HEAD'].includes(req.method)) return pass();
  if ((path === '/api/mail/webhook' || path === '/api/mail/unsubscribe') && req.method === 'POST') return pass();
  if (path === '/api/contact' && req.method === 'POST') return pass();
  if (path === '/mail/unsubscribe' && ['GET','HEAD'].includes(req.method)) return pass();
  // MCP is anonymous/read-only and validates Origin in its own transport handler.
  if (path === '/api/mcp' || path === '/api/mcp/personal' || path.startsWith('/api/oauth/') || path.startsWith('/.well-known/oauth-')) return pass();
  if (communityOnlyEnabled() && isExtendedFeaturePath(englishPagePath(path) ?? path)) {
    return path.startsWith('/api/')
      ? localizedError('proxy.featureUnavailable', 404)
      : NextResponse.redirect(publicUrl('/', req));
  }
  if (path === '/api/billing/webhook' && req.method === 'POST') return pass();
  if (/^\/api\/support\/webhooks\/[a-z]+$/.test(path) && req.method === 'POST') return pass();
  const canonical = englishPagePath(path);
  if (canonical && ['GET', 'HEAD'].includes(req.method)) {
    return NextResponse.redirect(publicUrl(localizedPublicPath(canonical, localized.lang ?? 'en') + req.nextUrl.search, req), 308);
  }
  if (['/login','/register','/forgot-password','/reset-password','/verify-email','/unavailable'].includes(path) || path.startsWith('/api/auth/') || path.startsWith('/_next/') || ['/favicon.ico', '/axly-notif.svg'].includes(path)) return pass();
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !isSameOrigin(req)) {
    logger.warn('security.origin_rejected', context());
    return localizedError('lib.mailhttp.origin.refused', 403);
  }
  if ((['GET', 'HEAD'].includes(req.method) && ['/support', '/support/thanks', '/api/support', '/api/support/receipt'].includes(path)) || (req.method === 'POST' && ['/api/support/checkout', '/api/support/capture'].includes(path))) return pass();
  // Public copies still require the origin check above and parent access checks in the handler.
  if (req.method === 'POST' && /^\/api\/prompts\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/copy$/i.test(path)) return pass();
  const publicPage = /^\/(?:explore(?:\/[^/]+)?|leaderboard|community|prompts\/[0-9a-f-]{36})?\/?$/i.test(path);
  const publicApi = /^\/api\/(?:me|stats|community|categories|ai-models|top|prompts(?:\/(?:random|[0-9a-f-]{36}(?:\/(?:comments|reviews))?))?)$/i.test(path);
  if (['GET','HEAD'].includes(req.method) && (publicPage || publicApi || path === '/api/community/catalog' || /^\/api\/prompts\/[0-9a-f-]{36}\/reuse$/i.test(path) || path.startsWith('/invite/') || path.startsWith('/api/invitations/'))) return pass();
  // Let Next render a genuine 404; unknown pages must not become login redirects.
  if (['GET','HEAD'].includes(req.method) && !path.startsWith('/api/') && !isKnownPrivatePage(path)) {
    // The catch-all page calls notFound(). Avoid an internal rewrite: behind
    // HTTPS termination its request origin can differ from Next's HTTP listener.
    const response = pass();
    response.headers.set('x-robots-tag', 'noindex');
    return response;
  }
  try { if (await getSessionFromRequest(req)) return pass(); }
  catch (error) {
    logger.error('proxy.session_unavailable', { ...context(), error });
    if (path.startsWith('/api/')) return localizedError('errors.unavailable', 503, { 'retry-after': '5' });
    const unavailable = new URL('/unavailable',req.url);
    return NextResponse.rewrite(unavailable,{request:{headers},status:503,headers:{'cache-control':'no-store','retry-after':'5'}});
  }
  if (path.startsWith('/api/')) return localizedError('errors.authentication', 401);
  const login = publicUrl('/login', req);
  login.searchParams.set('next', req.nextUrl.pathname + req.nextUrl.search);
  return NextResponse.redirect(login);
}
export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };

