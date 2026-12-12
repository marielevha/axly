import { NextResponse } from 'next/server';
import { listTrash, restoreTrash, TrashError } from '@/lib/trash';
import { isSameOrigin } from '@/lib/request-origin';
import { readMailJson, MailRequestError } from '@/lib/mail-http';
import { getRequestLang } from '@/lib/server-user';
export const dynamic = 'force-dynamic';
const headers = { 'cache-control': 'private, no-store' };
function failure(req: Request, error: unknown) {
  const status = error instanceof TrashError || error instanceof MailRequestError ? error.status : 503;
  const fr = getRequestLang(req) === 'fr';
  return NextResponse.json({ error: status === 401 ? (fr ? 'Connexion requise.' : 'Sign-in required.') : status === 404 ? (fr ? 'Élément introuvable.' : 'Item not found.') : status === 403 ? (fr ? 'Action interdite.' : 'Action forbidden.') : (fr ? 'Action indisponible. Réessayez.' : 'Action unavailable. Try again.') }, { status, headers });
}
export async function GET(req: Request) {
  try { return NextResponse.json(await listTrash(req), { headers }); } catch (error) { return failure(req, error); }
}
export async function POST(req: Request) {
  try {
    if (!isSameOrigin(req)) throw new TrashError(403);
    const body = await readMailJson(req, 1024);
    if (body.action !== 'restore' || typeof body.id !== 'string' || !['prompt', 'collection'].includes(String(body.kind))) throw new TrashError(400);
    return NextResponse.json(await restoreTrash(req, body.id, body.kind as 'prompt' | 'collection'), { headers });
  } catch (error) { return failure(req, error); }
}
