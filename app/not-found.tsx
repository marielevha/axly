'use client';

import { PublicPageShell } from '@/components/axly/PublicPageShell';
import { PublicLink } from '@/components/axly/PublicLink';
import { AxlyMascot } from '@/components/axly/AxlyMascot';
import { useI18n } from '@/lib/i18n';

export default function NotFound() {
  const { t } = useI18n();
  return <PublicPageShell><div className="mx-auto flex max-w-xl flex-col items-center gap-5 py-10 text-center"><AxlyMascot variant="curious" size={100} /><p className="font-display text-5xl font-bold text-brand">404</p><h1 className="font-display text-2xl font-bold">{t('seo.notFound.title')}</h1><p className="text-sm leading-7 text-subtle">{t('seo.notFound.body')}</p><PublicLink href="/explore" className="rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white">{t('AxlyApp.explore')}</PublicLink></div></PublicPageShell>;
}
