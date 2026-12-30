
import { translate } from "@/lib/translations";
import { mailAdmin, mailAdminData, MailAdminError } from '@/lib/mail-admin';
import { getIdentityPool } from '@/lib/db';
import { ensureMailSchema } from '@/lib/mail-schema';
import { sendMail } from '@/lib/mail';
import { transactionalTemplate } from '@/lib/mail-templates';
import { isSameOrigin } from '@/lib/request-origin';
import { mcpLanguage } from '@/lib/mcp-localization';
import { readMailJson, MailRequestError, mailApiText } from '@/lib/mail-http';
import { tokenHash } from '@/lib/auth/internal';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
async function handle(req: Request) {
  const headers = { 'cache-control': 'no-store' };
  try {
    if (req.method === 'GET') return Response.json(await mailAdminData(req), { headers });
    const user = await mailAdmin(req);
    if (!isSameOrigin(req)) throw new MailRequestError(translate('en', 'lib.mailhttp.origin.refused'), 403);
    const body = await readMailJson(req);
    if (body.action !== 'test') throw new MailRequestError(translate('en', 'ai.models.id.review.invalid.action'));
    await ensureMailSchema();
    const time = new Date().toISOString();
    const recent = await getIdentityPool().query(`INSERT INTO internal_auth_limits (key_hash,attempts,window_end) VALUES ($1,1,$2)
      ON CONFLICT(key_hash) DO UPDATE SET attempts=CASE WHEN internal_auth_limits.window_end<$3 THEN 1 ELSE internal_auth_limits.attempts+1 END,
      window_end=CASE WHEN internal_auth_limits.window_end<$3 THEN $2 ELSE internal_auth_limits.window_end END RETURNING attempts`, [tokenHash('mail-admin-test:'+user.sub), new Date(Date.now()+900000).toISOString(), time]);
    if (recent.rows[0].attempts > 3) throw new MailRequestError(translate('en', 'lib.mailhttp.too.many.test.requests.please.wait'), 429);
    const to = typeof body.to === 'string' && body.to.trim() ? body.to.trim() : user.email!;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || to.length > 254) throw new MailRequestError(translate('en', 'lib.mailhttp.invalid.email.address'));
    const lang = mcpLanguage(req), url = process.env.NEXT_PUBLIC_APP_URL || 'https://axly-prompt.com';
    const message = transactionalTemplate({ lang, title: translate(lang, "mail.admin.axly.your.test.email"), intro: translate(lang, "mail.admin.axly.s.email.delivery.is.ready.for.your"), action: translate(lang, "mail.admin.open.axly"), url, note: translate(lang, "mail.admin.this.message.was.requested.from.the.admin.console") });
    const queued = await sendMail({ to, ...message, kind: 'test', actorId: user.sub, lang, dedupeKey: 'admin-test/' + user.sub + '/' + Math.floor(Date.now() / 60000) });
    if (!queued) return Response.json({ error: translate(lang, "mail.admin.sending.unavailable.check.configuration.and.the.recipient.address") }, { status: 503, headers });
    return Response.json({ queued: true }, { headers });
  } catch (e) { const known = e instanceof MailAdminError || e instanceof MailRequestError; return Response.json({ error: mailApiText(req, known ? e.message : 'Email administration temporarily unavailable.') }, { status: known ? e.status : 503, headers }); }
}
export const GET = handle;
export const POST = handle;
