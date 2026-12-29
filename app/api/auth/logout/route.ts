import { NextResponse } from 'next/server';
import { isSameOrigin, publicUrl } from '@/lib/request-origin';
import { getIdentityPool as getDatabasePool } from '@/lib/db';
import { ensureInternalAuth, tokenHash } from '@/lib/auth/internal';
import { SESSION_COOKIE } from '@/lib/auth/session';
import { logger, requestFields } from '@/lib/logger';
import {mcpLanguage} from '@/lib/mcp-localization';
import {localizedPublicPath} from '@/lib/public-routes';
import {authErrorResponse} from '@/lib/auth/error-response';
async function logout(req: Request) {
  await ensureInternalAuth();
  const token = (req.headers.get('cookie') ?? '').match(/(?:^|;\s*)app_session=([^;]+)/)?.[1];
  if (token) await getDatabasePool().query('DELETE FROM internal_sessions WHERE token_hash=$1', [tokenHash(token)]);
  logger.info('auth.logout', { ...requestFields(req), hadSession: Boolean(token) });
  const response = NextResponse.redirect(publicUrl(localizedPublicPath('/',mcpLanguage(req)), req), 303);
  response.cookies.delete(SESSION_COOKIE);
  return response;
}
export async function GET(req: Request) {
  if (req.headers.get('sec-fetch-site') === 'cross-site') return authErrorResponse(req, 'auth.errors.origin', 403);
  return logout(req);
}
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return authErrorResponse(req, 'auth.errors.origin', 403);
  return logout(req);
}

