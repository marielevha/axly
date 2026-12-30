import { getSessionFromRequest } from '@/lib/auth/session';
import { promptImportEnabled, setPromptImportEnabled } from '@/lib/prompt-import-preferences';
import { isSameOrigin } from '@/lib/request-origin';
import { readMailJson, MailRequestError } from '@/lib/mail-http';
import { getRequestLang } from '@/lib/server-user';
import { translate } from '@/lib/translations';
export const dynamic = 'force-dynamic';
async function handle(req: Request) {
  const headers = { 'cache-control': 'no-store' };
  try {
    const user = await getSessionFromRequest(req);
    if (!user) return Response.json({}, { status: 401, headers });
    if (req.method === 'PATCH') {
      if (!isSameOrigin(req)) return Response.json({}, { status: 403, headers });
      const body = await readMailJson(req, 1024);
      if (typeof body.enabled !== 'boolean') throw new MailRequestError(translate('en', 'lib.mailhttp.invalid.preferences'));
      await setPromptImportEnabled(user.sub, body.enabled);
    }
    return Response.json({ enabled: await promptImportEnabled(user.sub) }, { headers });
  } catch (error) {
    return Response.json({ error: translate(getRequestLang(req), 'PromptImport.failed') }, { status: error instanceof MailRequestError ? error.status : 503, headers });
  }
}
export const GET = handle;
export const PATCH = handle;
