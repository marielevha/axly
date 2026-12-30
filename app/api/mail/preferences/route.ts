import { translate } from '@/lib/translations';
import { getSessionFromRequest } from '@/lib/auth/session';
import { mailPreferences, updateMailPreferences } from '@/lib/mail-preferences';
import { isSameOrigin } from '@/lib/request-origin';
import { readMailJson, MailRequestError, mailApiText } from '@/lib/mail-http';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
async function handle(req: Request) {
  const headers = { 'cache-control': 'no-store' };
  try {
    const user = await getSessionFromRequest(req); if (!user) throw new MailRequestError(translate('en', 'lib.mailhttp.authentication.required'), 401);
    if (req.method === 'GET') return Response.json(await mailPreferences(user.sub), { headers });
    if (!isSameOrigin(req)) throw new MailRequestError(translate('en', 'lib.mailhttp.origin.refused'), 403);
    const body = await readMailJson(req, 1024);
    if (typeof body.community !== 'boolean' || typeof body.teams !== 'boolean') throw new MailRequestError(translate('en', 'lib.mailhttp.invalid.preferences'));
    await updateMailPreferences(user.sub, body.community, body.teams);
    return Response.json({ ok: true }, { headers });
  } catch (e) { return Response.json({ error: mailApiText(req, e instanceof MailRequestError ? e.message : 'Email preferences temporarily unavailable.') }, { status: e instanceof MailRequestError ? e.status : 503, headers }); }
}
export const GET = handle;
export const PATCH = handle;
