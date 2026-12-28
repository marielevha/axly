'use client';

import { PublicLink as Link } from '@/components/axly/PublicLink';
import { ArrowUpRight, Coffee, Globe2, Sparkles } from 'lucide-react';
import { AxlyLogo } from '@/components/axly/AxlyMascot';
import { useAppFeatures } from '@/components/axly/AppFeatures';
import { useI18n } from '@/lib/i18n';
import { useAnalyticsPreferences } from './AnalyticsProvider';

export function AppFooter({signedIn}: {signedIn?: boolean}) {
  const {t} = useI18n();
  const {communityOnly,supportEnabled} = useAppFeatures();
  const analytics = useAnalyticsPreferences();
  const linkClass = 'w-fit rounded text-sm text-subtle transition-colors hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-4 focus-visible:ring-offset-panel';
  return <footer className="mt-8 border-t border-line bg-panel pb-24 lg:pb-0">
    <div className="mx-auto w-full max-w-[1280px] px-5 py-9 md:px-7 md:py-12">
      <div className="grid gap-9 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr] lg:gap-14">
        <div className="max-w-sm">
          <Link href="/" className="inline-flex rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand" aria-label={t('footer.home')}><AxlyLogo /></Link>
          <p className="mt-4 text-sm leading-7 text-subtle">{t('footer.description')}</p>
          <span className="mt-5 inline-flex items-center gap-2 rounded-full border border-line bg-page px-3 py-1.5 text-xs font-medium text-ink"><Globe2 size={14} className="text-brand" />{t('footer.communityFree')}</span>
        </div>
        <nav aria-label={t('footer.explore')} className="flex flex-col items-start gap-3">
          <h2 className="mb-1 text-xs font-bold uppercase tracking-wider text-ink">{t('footer.explore')}</h2>
          <Link className={linkClass} href="/explore">{t('AxlyApp.explore')}</Link>
          <Link className={linkClass} href="/leaderboard">{t('AxlyApp.the.podium')}</Link>
          <Link className={linkClass} href="/community">{t('AxlyApp.the.club')}</Link>
          <Link className={linkClass} href="/product">{t('product.discover')}</Link>
          <Link className={linkClass} href="/pricing">{t('public.pricing.link')}</Link>
          {signedIn === false && <Link className={linkClass} href="/register">{t('footer.join')}</Link>}
          {signedIn === true && <Link className={linkClass} href="/settings">{t('AxlyApp.account.settings')}</Link>}
        </nav>
        <div className="flex flex-col items-start gap-3 sm:col-span-2 lg:col-span-1">
          <h2 className="mb-1 text-xs font-bold uppercase tracking-wider text-ink">{t(communityOnly ? 'footer.yourIdeas' : 'footer.goFurther')}</h2>
          <p className="max-w-sm text-sm leading-7 text-subtle">{t(communityOnly ? 'footer.communityDescription' : 'footer.teamsDescription')}</p>
          <Link href={communityOnly ? '/explore' : '/teams/create'} className="inline-flex items-center gap-2 rounded-xl border border-brand/25 bg-brand/10 px-4 py-2.5 text-sm font-semibold text-brand transition-colors hover:bg-brand/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"><Sparkles size={15} />{t(communityOnly ? 'footer.discover' : 'footer.createTeam')}<ArrowUpRight size={15} aria-hidden="true" /></Link>
          {supportEnabled && <Link href="/support" className={`${linkClass} mt-1 inline-flex items-center gap-2`}><Coffee size={15} />{t('AxlyApp.buy.axly.a.coffee')}</Link>}
        </div>
      </div>
      <div className="mt-9 flex flex-col gap-3 border-t border-line pt-5 text-xs text-subtle sm:flex-row sm:items-center sm:justify-between">
        <p>{t('footer.copyright',{year:new Date().getUTCFullYear()})}</p>
        <p className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden="true" />{t('footer.signoff')}</p>
      </div>
      <nav aria-label={t('public.legal.navigation')} className="mt-4 flex flex-wrap gap-x-5 gap-y-3 text-xs text-subtle"><Link href="/terms" className="hover:text-brand hover:underline">{t('public.terms.title')}</Link><Link href="/privacy" className="hover:text-brand hover:underline">{t('public.privacy.title')}</Link><Link href="/refunds" className="hover:text-brand hover:underline">{t('public.refunds.title')}</Link>{analytics.enabled && <button type="button" onClick={analytics.openPreferences} className="cursor-pointer hover:text-brand hover:underline">{t('analytics.preferences')}</button>}</nav>
    </div>
  </footer>;
}
