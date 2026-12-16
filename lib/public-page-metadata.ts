import { translate, type MessageKey } from '@/lib/translations';
import { publicLanguage, seoMetadata } from '@/lib/seo-metadata';
export async function publicPageMetadata(kind:'product'|'pricing'|'terms'|'privacy'|'refunds',index=true) {
  const lang=await publicLanguage();
  return seoMetadata(`/${kind}`, lang, `${translate(lang,`public.${kind}.title` as MessageKey)} · Axly`, translate(lang,`public.${kind}.description` as MessageKey), index);
}
