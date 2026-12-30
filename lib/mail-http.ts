
import { translate } from "@/lib/translations";
import { mcpLanguage } from '@/lib/mcp-localization';
export class MailRequestError extends Error { constructor(message: string, public status = 400) { super(message); } }
export async function readMailJson(req: Request, maximum = 2048): Promise<Record<string, unknown>> {
  if (req.headers.get('content-type')?.split(';')[0] !== 'application/json') throw new MailRequestError(translate('en', 'ai.models.invalid.request'), 415);
  const reader = req.body?.getReader(); if (!reader) throw new MailRequestError(translate('en', 'ai.models.invalid.request'));
  const chunks: Uint8Array[] = []; let size = 0;
  while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > maximum) { await reader.cancel(); throw new MailRequestError(translate('en', 'lib.mailhttp.request.too.large'), 413); } chunks.push(value); }
  try { const data = JSON.parse(Buffer.concat(chunks).toString('utf8')); if (!data || Array.isArray(data) || typeof data !== 'object') throw Error(); return data; } catch { throw new MailRequestError(translate('en', 'ai.models.invalid.request')); }
}
export function mailApiText(req: Request, english: string): string {
  if (mcpLanguage(req) !== 'fr') return english;
  const translations: Record<string, string> = {
    [translate('en', 'lib.mailhttp.authentication.required')]: translate('fr', "lib.mailhttp.authentication.required"), [translate('en', 'lib.mailhttp.global.administrator.access.required')]: translate('fr', "lib.mailhttp.global.administrator.access.required"),
    [translate('en', 'lib.mailhttp.origin.refused')]: translate('fr', "lib.mailhttp.origin.refused"), [translate('en', 'ai.models.invalid.request')]: translate('fr', "ai.models.invalid.request"), [translate('en', 'lib.mailhttp.request.too.large')]: translate('fr', "lib.mailhttp.request.too.large"),
    [translate('en', 'ai.models.id.review.invalid.action')]: translate('fr', "ai.models.id.review.invalid.action"), [translate('en', 'lib.mailhttp.invalid.filter')]: translate('fr', "lib.mailhttp.invalid.filter"), [translate('en', 'lib.mailhttp.invalid.preferences')]: translate('fr', "lib.mailhttp.invalid.preferences"),
    [translate('en', 'lib.mailhttp.invalid.email.address')]: translate('fr', "lib.mailhttp.invalid.email.address"), [translate('en', 'lib.mailhttp.too.many.test.requests.please.wait')]: translate('fr', "lib.mailhttp.too.many.test.requests.please.wait"),
    [translate('en', 'lib.mailhttp.email.administration.temporarily.unavailable')]: translate('fr', "lib.mailhttp.email.administration.temporarily.unavailable"),
    [translate('en', 'lib.mailhttp.email.preferences.temporarily.unavailable')]: translate('fr', "lib.mailhttp.email.preferences.temporarily.unavailable"),
  };
  return translations[english] ?? english;
}
