import { LangProvider } from '@/lib/i18n';
import { translate } from '@/lib/translations';
import type { ReactNode } from 'react';
import './globals.css';
import { AppFeatures } from '@/components/axly/AppFeatures';
import { communityOnlyEnabled, supportEnabled } from '@/lib/app-features';
import { ToastViewport } from '@/components/axly/ToastViewport';
import { cookies, headers } from 'next/headers';
import { LOCALE_HEADER } from '@/lib/public-routes';
import { LANG_COOKIE, resolveLanguage } from '@/lib/language';
import { SessionCacheProvider } from '@/components/axly/SessionCache';
import { SessionActivity } from '@/components/auth/SessionActivity';
import { AnalyticsProvider } from '@/components/axly/AnalyticsProvider';
import { analyticsConfiguration } from '@/lib/analytics-config';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const lang = resolveLanguage((await headers()).get(LOCALE_HEADER) ?? (await cookies()).get(LANG_COOKIE)?.value);
  return { title: translate(lang, 'metadata.title'), description: translate(lang, 'metadata.description'), robots: { index: false, follow: false } };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const lang = resolveLanguage((await headers()).get(LOCALE_HEADER) ?? (await cookies()).get(LANG_COOKIE)?.value);
  return (
    <html lang={lang} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: 'try{document.documentElement.classList.toggle("dark",localStorage.getItem("axly-theme")==="dark")}catch{}' }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=DM+Sans:wght@400;500;700&display=swap" rel="stylesheet" />
        <link
          rel="icon"
          href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='20' fill='%23EB6739'/%3E%3Ccircle cx='22' cy='26' r='4' fill='%23FED7AA'/%3E%3Ccircle cx='42' cy='26' r='4' fill='%23FED7AA'/%3E%3Cpath d='M24 38 q8 8 16 0' stroke='%23012D48' stroke-width='3.5' fill='none' stroke-linecap='round'/%3E%3Cpath d='M10 20 q-4 6 0 12' stroke='%23FED7AA' stroke-width='4' fill='none' stroke-linecap='round'/%3E%3Cpath d='M54 20 q4 6 0 12' stroke='%23FED7AA' stroke-width='4' fill='none' stroke-linecap='round'/%3E%3C/svg%3E"
        />
      </head>
      <body suppressHydrationWarning>
        <LangProvider initialLang={lang}><SessionCacheProvider><SessionActivity /><AnalyticsProvider configuration={analyticsConfiguration()}><AppFeatures communityOnly={communityOnlyEnabled()} supportEnabled={supportEnabled()}>{children}<ToastViewport /></AppFeatures></AnalyticsProvider></SessionCacheProvider></LangProvider>
      </body>
    </html>
  );
}
