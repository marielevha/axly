'use client';

import Image from 'next/image';
import { PublicLink as Link } from '@/components/axly/PublicLink';
import { ArrowRight, BookOpen, Copy, FolderOpen, LockKeyhole, ShieldCheck, Users } from 'lucide-react';
import { PublicPageShell } from '@/components/axly/PublicPageShell';
import { WorkspacePlanFeatures } from '@/components/axly/WorkspacePlanFeatures';
import { useI18n } from '@/lib/i18n';
import { AVAILABLE_WORKSPACE_PLANS } from '@/lib/workspace-plans';

export function PublicProductPage() {
  const { t, lang } = useI18n();
  return <PublicPageShell>
    <section className="relative overflow-hidden rounded-3xl border border-line bg-panel p-6 md:p-12">
      <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-brand/10" aria-hidden="true" />
      <div className="relative max-w-3xl">
        <p className="text-xs font-bold uppercase tracking-widest text-brand">{t('product.eyebrow')}</p>
        <h1 className="mt-4 font-display text-3xl font-bold leading-tight tracking-tight md:text-5xl">{t('product.title')}</h1>
        <p className="mt-6 text-base leading-8 text-subtle">{t('product.intro')}</p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Link href="/pricing" className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white hover:opacity-90">{t('product.pricing')}<ArrowRight size={16} aria-hidden="true" /></Link>
          <Link href="/explore" className="rounded-xl border border-line px-5 py-3 text-sm font-semibold hover:border-brand">{t('product.community.cta')}</Link>
        </div>
      </div>
    </section>

    <section className="mt-6 grid gap-4 md:grid-cols-3" aria-label={t('product.features.title')}>
      {([{ key: 'library', icon: BookOpen }, { key: 'collections', icon: FolderOpen }, { key: 'members', icon: ShieldCheck }] as const).map(({ key, icon: Icon }) => <article key={key} className="rounded-2xl border border-line bg-panel p-6"><Icon size={22} className="text-brand" aria-hidden="true" /><h2 className="mt-4 font-display text-lg font-bold">{t(`product.feature.${key}.title`)}</h2><p className="mt-3 text-sm leading-7 text-subtle">{t(`product.feature.${key}.body`)}</p></article>)}
    </section>

    <section className="mt-12">
      <h2 className="font-display text-2xl font-bold">{t('product.screens.title')}</h2>
      <p className="mt-3 max-w-3xl text-sm leading-7 text-subtle">{t('product.screens.note')}</p>
      <div className="mt-6 space-y-8">{(['library', 'collections', 'members'] as const).map(key => <figure key={key} className="overflow-hidden rounded-2xl border border-line bg-panel"><Image src={`/product/${key}-${lang}.jpg`} width={1440} height={960} alt={t(`product.screen.${key}.alt`)} sizes="(max-width: 1280px) 100vw, 1200px" className="product-screen-light h-auto w-full" /><Image src={`/product/${key}-${lang}-dark.jpg`} width={1440} height={960} alt={t(`product.screen.${key}.alt`)} sizes="(max-width: 1280px) 100vw, 1200px" className="product-screen-dark h-auto w-full" /><figcaption className="border-t border-line p-5"><h3 className="font-display text-lg font-bold">{t(`product.feature.${key}.title`)}</h3><p className="mt-2 text-sm leading-7 text-subtle">{t(`product.screen.${key}.caption`)}</p></figcaption></figure>)}</div>
    </section>

    <section className="mt-12 rounded-3xl border border-brand/20 bg-brand/5 p-6 md:p-8">
      <h2 className="font-display text-2xl font-bold">{t('product.workflow.title')}</h2>
      <ol className="mt-6 grid gap-6 md:grid-cols-3">{([{ key: 'save', icon: BookOpen }, { key: 'share', icon: Users }, { key: 'reuse', icon: Copy }] as const).map(({ key, icon: Icon }, index) => <li key={key}><p className="flex items-center gap-2 text-sm font-bold"><Icon size={18} className="text-brand" aria-hidden="true" />{index + 1}. {t(`product.step.${key}.title`)}</p><p className="mt-3 text-sm leading-7 text-subtle">{t(`product.step.${key}.body`)}</p></li>)}</ol>
      <p className="mt-7 border-t border-brand/20 pt-5 text-sm leading-7 text-ink">{t('product.ai')}</p>
    </section>

    <section className="mt-12">
      <h2 className="font-display text-2xl font-bold">{t('product.plans.title')}</h2>
      <p className="mt-3 text-sm leading-7 text-subtle">{t('product.plans.body')}</p>
      <div className="mt-6 grid gap-5 md:grid-cols-2">{AVAILABLE_WORKSPACE_PLANS.map(({ key: plan, name }) => <article key={plan} className="flex flex-col rounded-2xl border border-line bg-panel p-6"><h3 className="font-display text-xl font-bold">{name}</h3><WorkspacePlanFeatures plan={plan} className="mt-5 flex-1" /><Link href="/pricing" className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-brand">{t('product.pricing')}<ArrowRight size={15} aria-hidden="true" /></Link></article>)}</div>
      <p className="mt-5 text-sm leading-7 text-subtle">{t('product.delivery')}</p>
    </section>

    <section className="mt-10 flex flex-col gap-5 rounded-2xl border border-line bg-panel p-6 md:flex-row md:items-center md:justify-between"><div><h2 className="flex items-center gap-2 font-display text-xl font-bold"><LockKeyhole size={20} className="text-brand" aria-hidden="true" />{t('product.community.title')}</h2><p className="mt-3 max-w-3xl text-sm leading-7 text-subtle">{t('product.community.body')}</p></div><Link href="/explore" className="shrink-0 text-sm font-semibold text-brand">{t('product.community.cta')}</Link></section>
    <nav aria-label={t('public.legal.navigation')} className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-3 text-sm text-brand"><Link href="/terms" className="underline">{t('public.terms.title')}</Link><Link href="/privacy" className="underline">{t('public.privacy.title')}</Link><Link href="/refunds" className="underline">{t('public.refunds.title')}</Link><Link href="/terms#publisher" className="underline">{t('public.legal.contact')}</Link></nav>
  </PublicPageShell>;
}
