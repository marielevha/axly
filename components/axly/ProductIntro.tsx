'use client';

import { PublicLink as Link } from '@/components/axly/PublicLink';
import { ArrowUpRight, Library } from 'lucide-react';
import { useI18n } from '@/lib/i18n';

/** Compact Community card, placed after the podium even during initial rendering. */
export function ProductIntro() {
  const { t } = useI18n();
  return <section id="axly-teams" aria-labelledby="axly-teams-title" className="flex flex-col gap-4 rounded-2xl border border-line bg-panel p-5 sm:flex-row sm:items-center sm:justify-between">
    <div className="flex items-center gap-3">
      <span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand sm:flex"><Library size={21} aria-hidden="true" /></span>
      <div>
        <h2 id="axly-teams-title" className="font-display text-base font-bold text-ink">{t('product.home.title')}</h2>
        <p className="mt-1 text-sm leading-6 text-subtle">{t('product.home.body')}</p>
      </div>
    </div>
    <Link href="/product" className="inline-flex w-fit shrink-0 items-center gap-2 rounded-xl border border-brand/25 bg-brand/10 px-4 py-2.5 text-sm font-semibold text-brand hover:bg-brand/15">{t('product.discover')}<ArrowUpRight size={15} aria-hidden="true" /></Link>
  </section>;
}
