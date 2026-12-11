import { unsubscribeMail } from '@/lib/mail-preferences';
import { readMailJson, MailRequestError } from '@/lib/mail-http';
export const runtime = 'nodejs';
export async function POST(req: Request) {
  try {
    const url = new URL(req.url); let token: unknown = url.searchParams.get('token');
    if (!token) token = (await readMailJson(req)).token;
    const updated = await unsubscribeMail(token);
    // One-click mail-provider requests are intentionally cookie-free and idempotent.
    return url.searchParams.has('token') ? new Response(null, { status: 204 }) : Response.json({ updated }, { status: updated ? 200 : 400, headers: { 'cache-control': 'no-store' } });
  } catch (e) { return new Response(null, { status: e instanceof MailRequestError ? e.status : 503 }); }
}
