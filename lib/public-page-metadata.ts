import { cookies } from 'next/headers';
import { LANG_COOKIE, resolveLanguage } from '@/lib/language';
import { translate, type MessageKey } from '@/lib/translations';
export async function publicPageMetadata(kind:'pricing'|'terms'|'privacy'|'refunds',index=true) {
  const lang=resolveLanguage((await cookies()).get(LANG_COOKIE)?.value);
  return {title:`${translate(lang,`public.${kind}.title` as MessageKey)} · Axly`,description:translate(lang,`public.${kind}.description` as MessageKey),robots:{index,follow:true},alternates:{canonical:`https://axly-prompt.com/${kind}`}};
}
