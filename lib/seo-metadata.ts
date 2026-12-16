import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import { LANG_COOKIE, resolveLanguage, type Lang } from '@/lib/language';
import { localizedPublicPath, LOCALE_HEADER } from '@/lib/public-routes';
import { seoOrigin } from '@/lib/seo-origin';

export async function publicLanguage(): Promise<Lang> {
  return resolveLanguage((await headers()).get(LOCALE_HEADER) ?? (await cookies()).get(LANG_COOKIE)?.value);
}

export function seoMetadata(path: string, lang: Lang, title: string, description: string, index = true): Metadata {
  const origin = seoOrigin();
  const canonical = origin + localizedPublicPath(path, lang);
  return {
    title, description,
    robots: { index, follow: index },
    alternates: { canonical, languages: { en: origin + localizedPublicPath(path, 'en'), fr: origin + localizedPublicPath(path, 'fr'), 'x-default': origin + localizedPublicPath(path, 'en') } },
    openGraph: { title, description, url: canonical, siteName: 'Axly', type: 'website', locale: lang === 'fr' ? 'fr_FR' : 'en_US' },
    twitter: { card: 'summary', title, description },
  };
}
