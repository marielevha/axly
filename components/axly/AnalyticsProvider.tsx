'use client';

import Script from 'next/script';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import type { AnalyticsConfiguration } from '@/lib/analytics-config';
import { analyticsScriptReady, chooseAnalyticsConsent, configureAnalytics, getAnalyticsConsent, getAnalyticsPage, prepareAnalytics, subscribeAnalytics, syncAnalyticsPage } from '@/lib/analytics-client';
import { PublicLink } from './PublicLink';
import { Button } from './ui';

const Context = createContext({ enabled: false, openPreferences: () => {} });
export const useAnalyticsPreferences = () => useContext(Context);

export function AnalyticsProvider({ configuration, children }: { configuration: AnalyticsConfiguration; children: ReactNode }) {
  const pathname = usePathname();
  const { t } = useI18n();
  const [, refresh] = useState(0);
  const [hydrated, setHydrated] = useState(false), [preferencesOpen, setPreferencesOpen] = useState(false), [loadTag, setLoadTag] = useState(false);
  useLayoutEffect(() => {
    configureAnalytics(configuration); setHydrated(true);
    return subscribeAnalytics(() => refresh(value => value + 1));
  }, [configuration.enabled, configuration.measurementId]);
  const consent = hydrated ? getAnalyticsConsent() : null;
  const eligible = hydrated && Boolean(getAnalyticsPage());
  useEffect(() => {
    if (!hydrated) return;
    if (prepareAnalytics()) setLoadTag(true);
    syncAnalyticsPage();
  }, [hydrated, pathname, consent, eligible]);
  const visible = configuration.enabled && hydrated && (preferencesOpen || consent === null && eligible);
  return <Context.Provider value={{ enabled: configuration.enabled, openPreferences: () => setPreferencesOpen(true) }}>
    {children}
    {loadTag && <Script id="axly-ga4" src={`https://www.googletagmanager.com/gtag/js?id=${configuration.measurementId}`} strategy="afterInteractive" referrerPolicy="no-referrer" onReady={analyticsScriptReady} />}
    {visible && <section role="region" aria-label={t('analytics.consent.title')} data-analytics-consent className="fixed inset-x-4 bottom-24 z-[80] mx-auto max-w-2xl rounded-2xl border border-line bg-panel p-5 text-ink shadow-xl sm:left-6 sm:right-auto lg:bottom-6">
      <div className="flex items-start justify-between gap-4"><h2 className="font-display text-base font-bold">{t('analytics.consent.title')}</h2>{consent && <button type="button" aria-label={t('common.close')} onClick={() => setPreferencesOpen(false)} className="rounded-full p-1 text-subtle hover:text-ink"><X size={18} /></button>}</div>
      <p className="mt-2 text-sm leading-6 text-subtle">{t('analytics.consent.description')}</p>
      {consent && <p className="mt-2 text-xs text-subtle" role="status">{t(consent === 'granted' ? 'analytics.consent.accepted' : 'analytics.consent.refused')}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3"><Button type="button" variant="outline" onClick={() => { chooseAnalyticsConsent('granted'); setPreferencesOpen(false); }}>{t('analytics.consent.accept')}</Button><Button type="button" variant="outline" onClick={() => { chooseAnalyticsConsent('denied'); setPreferencesOpen(false); }}>{t('analytics.consent.refuse')}</Button><PublicLink href="/privacy" className="text-xs font-semibold text-brand underline">{t('analytics.consent.learnMore')}</PublicLink></div>
    </section>}
  </Context.Provider>;
}
