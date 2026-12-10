import { NextResponse } from 'next/server';
import { publicUrl } from '@/lib/request-origin';
export async function GET(req: Request) { return NextResponse.redirect(publicUrl('/login', req)); }

