import { NextResponse } from 'next/server';
import { mcpLanguage as requestLanguage } from '@/lib/mcp-localization';
import { translate } from '@/lib/translations';

type AuthErrorKey = 'auth.errors.origin' | 'auth.errors.payload' | 'auth.errors.request' | 'auth.errors.credentials' | 'auth.errors.denied' | 'auth.errors.registration' | 'auth.errors.creation';
/** Keep status codes and generic account errors identical in both languages. */
export function authErrorResponse(req: Request, key: AuthErrorKey, status: number) {
  const lang = requestLanguage(req);
  return NextResponse.json({ error: translate(lang, key) }, { status, headers: {
    'content-language': lang,
    'cache-control': 'private, no-store',
    vary: 'Cookie, Accept-Language',
  } });
}
