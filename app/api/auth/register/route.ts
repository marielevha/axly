import { NextResponse } from 'next/server';
import { isSameOrigin } from '@/lib/request-origin';
import { createUser, ensureInternalAuth } from '@/lib/auth/internal';
import { getIdentityPool as getDatabasePool } from '@/lib/db';
import { requestAccountLink } from '@/lib/auth/security';
import { mcpLanguage as requestLanguage } from '@/lib/mcp-localization';
import { authErrorResponse } from '@/lib/auth/error-response';
export async function GET() {
  await ensureInternalAuth();
  const result = await getDatabasePool().query('SELECT count(*) AS n FROM internal_users');
  const headers: Record<string, string> = { 'cache-control': 'no-store' };
  if (process.env.NODE_ENV === 'development' && process.env.SQLITE_PATH === '.tools/integration.sqlite') headers['x-axly-integration'] = '1';
  if (process.env.NODE_ENV === 'development' && process.env.AXLY_TEST_RUN === '1' && process.env.DB_PROVIDER === 'postgres' && /^axly_test_[a-f0-9]{24}$/.test(process.env.AXLY_TEST_DATABASE ?? '')) {
    const actual = await getDatabasePool().query('SELECT current_database() AS name');
    if (actual.rows[0].name === process.env.AXLY_TEST_DATABASE) headers['x-axly-postgres-test'] = actual.rows[0].name;
  }
  return NextResponse.json({ setupRequired: Number(result.rows[0].n) === 0 }, { headers });
}
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return authErrorResponse(req, 'auth.errors.origin', 403);
  if (Number(req.headers.get('content-length') ?? 0) > 8192) return authErrorResponse(req, 'auth.errors.payload', 413);
  let body;
  try { body = await req.json(); } catch { return authErrorResponse(req, 'auth.errors.request', 400); }
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || name.length < 2 || name.length > 80 || password.length < 12 || password.length > 128) {
    return authErrorResponse(req, 'auth.errors.registration', 400);
  }
  try { await createUser(email, name, password); }
  catch (error) {
    const code = (error as { code?: string }).code;
    const sqliteCode = (error as { errcode?: number }).errcode;
    if (code === '23505' || sqliteCode === 2067 || sqliteCode === 1555) return authErrorResponse(req, 'auth.errors.creation', 409);
    throw error;
  }
  let emailVerificationSent = false;
  try { emailVerificationSent = await requestAccountLink('verify',email,false,requestLanguage(req)); } catch { /* Registration remains usable when delivery is unavailable. */ }
  return NextResponse.json({ created: true, emailVerificationSent }, { status: 201 });
}

