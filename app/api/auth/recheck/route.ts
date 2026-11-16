import { NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth/session';
export async function GET(req: Request) {
  return NextResponse.redirect(new URL(await getSessionFromRequest(req) ? '/' : '/login', req.url));
}

