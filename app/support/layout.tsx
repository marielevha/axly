import type { ReactNode } from 'react';
import { cookies, headers } from 'next/headers';
import { translate } from '@/lib/translations';
import { LOCALE_HEADER } from '@/lib/public-routes';
import { LANG_COOKIE, resolveLanguage } from '@/lib/language';
export async function generateMetadata() {
  const lang = resolveLanguage((await headers()).get(LOCALE_HEADER) ?? (await cookies()).get(LANG_COOKIE)?.value);
  return { title: translate(lang, 'ui.support.metadataTitle'), referrer: 'no-referrer' as const, robots: { index: false, follow: false } };
}
export default function SupportLayout({ children }: { children: ReactNode }) { return <>{children}</>; }
