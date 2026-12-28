'use client';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import { paginationItems, type Pagination } from '@/lib/pagination';
import { cn } from '@/lib/utils';
import { Button } from './ui';

export function PaginationControls({ pagination, onPage, loading = false, label, compact = false }: { pagination?: Pagination; onPage: (page: number) => void; loading?: boolean; label?: string; compact?: boolean }) {
  const { t } = useI18n();
  if (!pagination) return null;
  const { page, pageSize, total, totalPages } = pagination;
  return <div className="space-y-2 py-3">
    <p className="text-center text-xs text-subtle" role="status" aria-live="polite">{t('pagination.results', { start: total ? (page - 1) * pageSize + 1 : 0, end: Math.min(page * pageSize, total), total })}</p>
    {totalPages > 1 && <nav aria-label={label ?? t('pagination.label')} className="flex flex-wrap items-center justify-center gap-1.5">
      <Button size="sm" variant="outline" disabled={loading || page <= 1} aria-label={t('pagination.previous')} onClick={() => onPage(page - 1)}><ChevronLeft size={15} /></Button>
      {compact ? <span aria-current="page" data-page={page} className="text-xs text-subtle">{t('pagination.current', { page, total: totalPages })}</span> : paginationItems(page, totalPages).map((item, i) => item === 'gap' ? <span key={`gap-${i}`} className="px-1 text-subtle" aria-hidden>…</span> : <button key={item} type="button" disabled={loading} aria-current={item === page ? 'page' : undefined} aria-label={t('ExploreView.pagination.page', { page: item })} onClick={() => onPage(item)} className={cn('h-9 min-w-9 rounded-lg border px-2 text-xs font-semibold disabled:opacity-50', item === page ? 'border-brand bg-brand text-white' : 'border-line bg-panel text-ink hover:border-brand')}>{item}</button>)}
      <Button size="sm" variant="outline" disabled={loading || page >= totalPages} aria-label={t('pagination.next')} onClick={() => onPage(page + 1)}><ChevronRight size={15} /></Button>
    </nav>}
  </div>;
}
