
import { translate } from "@/lib/translations";
import type { Lang } from '@/lib/language';
export const escapeMail = (value: string) => value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
export function transactionalTemplate(input: { lang: Lang; title: string; intro: string; action: string; url: string; note: string }) {
  const { lang, title, intro, action, url, note } = input;
  const footer = translate(lang, "mail.templates.did.not.request.this.you.can.ignore.this");
  const text = `${title}\n\n${intro}\n\n${action}: ${url}\n\n${note}\n\n${footer}\nAxly — axly-prompt.com`;
  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#fff8ed;font-family:Arial,sans-serif;color:#012D48"><table role="presentation" width="100%"><tr><td style="padding:32px 16px"><table role="presentation" width="100%" style="max-width:560px;margin:auto;background:white;border:1px solid #FED7AA;border-radius:24px"><tr><td style="padding:32px"><p style="font-size:24px;font-weight:bold;color:#EB6739">Axly</p><h1 style="font-size:24px">${escapeMail(title)}</h1><p style="line-height:1.7">${escapeMail(intro)}</p><p style="margin:28px 0"><a href="${escapeMail(url)}" style="display:inline-block;padding:14px 20px;background:#EB6739;border-radius:12px;color:white;text-decoration:none;font-weight:bold">${escapeMail(action)}</a></p><p style="font-size:13px;line-height:1.6">${escapeMail(note)}</p><p style="font-size:12px;line-height:1.6;color:#64748b">${escapeMail(footer)}</p><p style="font-size:11px;color:#64748b">Axly · axly-prompt.com</p></td></tr></table></td></tr></table></body></html>`;
  return { subject: title, text, html };
}
