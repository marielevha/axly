import { mcpLanguage } from '@/lib/mcp-localization';
import { translate } from '@/lib/translations';
import { NextResponse } from 'next/server';
import { getSessionFromRequest, SESSION_COOKIE } from '@/lib/auth/session';
import { isSameOrigin } from '@/lib/request-origin';
import { logger } from '@/lib/logger';

async function activity(req: Request, touch: boolean) {
  if (touch && !isSameOrigin(req)) return NextResponse.json({error:translate(mcpLanguage(req), "api.forbidden")}, {status:403});
  try {
    const session = await getSessionFromRequest(req, touch);
    const response = NextResponse.json({authenticated:!!session,expiresAt:session?.expiresAt ?? null}, {status:session ? 200 : 401,headers:{'cache-control':'no-store'}});
    if (!session) response.cookies.delete(SESSION_COOKIE);
    return response;
  } catch (error) {
    logger.error('auth.activity_unavailable',{error});
    return NextResponse.json({error:translate(mcpLanguage(req), "api.unavailable")}, {status:503,headers:{'cache-control':'no-store'}});
  }
}
export const GET = (req: Request) => activity(req,false);
export const POST = (req: Request) => activity(req,true);
