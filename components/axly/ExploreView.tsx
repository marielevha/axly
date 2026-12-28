"use client";
import { ApiErrorNotice } from "@/components/axly/ApiErrorNotice";
import { workspacePagePath } from '@/lib/workspace-client';
import { useSessionViewState } from '@/lib/use-session-view-state';
import { paginationItems, positiveInteger, type Pagination } from '@/lib/pagination';


import { useEffect, useState } from "react";
import { Search, LayoutGrid, List, SlidersHorizontal, X, ChevronLeft, ChevronRight } from "lucide-react";
import type { Prompt, Category } from "@/lib/types";
import { useApi } from "@/lib/client";
import type { AiModelItem } from "@/components/axly/ModelPicker";
import { useI18n, tModel } from "@/lib/i18n";
import { PromptCard, PromptRow, CategoryPill } from "@/components/axly/PromptCard";
import { EmptyState, Button } from "@/components/axly/ui";
import * as LucideIcons from "lucide-react";
import { cn } from "@/lib/utils";

const ICONS: Record<string, React.ElementType> = {
  PenLine: LucideIcons.PenLine,
  Code2: LucideIcons.Code2,
  Megaphone: LucideIcons.Megaphone,
  BarChart3: LucideIcons.BarChart3,
  Package: LucideIcons.Package,
  Palette: LucideIcons.Palette,
  GraduationCap: LucideIcons.GraduationCap,
  Zap: LucideIcons.Zap,
  Sparkles: LucideIcons.Sparkles,
};

interface ExplorePreferences { search: string; model: string; sort: 'popular' | 'newest' | 'rating' | 'copies'; view: 'grid' | 'list'; showFilters: boolean; page: number; pageCategory: string | null }
const DEFAULT_PREFERENCES: ExplorePreferences = { search: '', model: '', sort: 'popular', view: 'grid', showFilters: false, page: 1, pageCategory: null };
function parsePreferences(value: unknown): ExplorePreferences | null {
  const p = value as Partial<ExplorePreferences> | null;
  if (!p || typeof p.search !== 'string' || p.search.length > 500 || typeof p.model !== 'string' || p.model.length > 200 || !['popular','newest','rating','copies'].includes(p.sort ?? '') || !['grid','list'].includes(p.view ?? '') || typeof p.showFilters !== 'boolean') return null;
  return { search: p.search, model: p.model, sort: p.sort!, view: p.view!, showFilters: p.showFilters, page: positiveInteger(p.page, 1), pageCategory: typeof p.pageCategory === 'string' ? p.pageCategory : null };
}

export function ExploreView({
  onOpenPrompt,
  categories,
  onSignIn,
  signedIn,
  initialCategory = null,
  initialPrompts,
  onCategoryChange,
}: {
  onOpenPrompt: (id: string) => void;
  categories: Category[];
  onSignIn: () => void;
  signedIn: boolean;
  initialCategory?: string | null;
  initialPrompts?: Prompt[];
  onCategoryChange?: (category: string | null) => void;
}) {
  const { t, lang } = useI18n();
  const [preferences, setPreferences] = useSessionViewState('explore', DEFAULT_PREFERENCES, parsePreferences);
  const { search, model, sort, view, showFilters } = preferences;
  const setSearch = (search: string) => setPreferences(p => ({ ...p, search, page: 1 }));
  const setModel = (model: string) => setPreferences(p => ({ ...p, model, page: 1 }));
  const setSort = (sort: ExplorePreferences['sort']) => setPreferences(p => ({ ...p, sort, page: 1 }));
  const setView = (view: ExplorePreferences['view']) => setPreferences(p => ({ ...p, view }));
  const setShowFilters = (showFilters: boolean) => setPreferences(p => ({ ...p, showFilters }));
  const [category, setCategory] = useState<string | null>(initialCategory);
  const page = preferences.pageCategory === category ? preferences.page : 1;
  const selectCategory = (category: string | null) => {
    setPreferences(p => ({ ...p, page: 1, pageCategory: category }));
    setCategory(category); onCategoryChange?.(category);
  };
  const modelsApi = useApi<{ models: AiModelItem[] }>("/api/ai-models");

  const [searchDebounce, setSearchDebounce] = useState("");

  // debounce search
  useEffect(() => {
    const t = setTimeout(() => setSearchDebounce(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  const params = new URLSearchParams({ sort, page: String(page) });
  if (searchDebounce) params.set('search',searchDebounce);
  if (category) params.set('category',category);
  if (model) params.set('model',model);
  const promptsApi = useApi<{ prompts: Prompt[]; pagination?: Pagination }>(`/api/prompts?${params}`, [], initialPrompts && page === 1 && category === initialCategory && !search && !model && sort === 'popular' ? { prompts: initialPrompts } : null);
  const results = promptsApi.data?.prompts ?? [];
  const loading = promptsApi.loading || search !== searchDebounce;
  const pagination = promptsApi.data?.pagination;
  const changePage = (page: number) => {
    setPreferences(p => ({ ...p, page, pageCategory: category }));
    document.getElementById('explore-results')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };

  const hasFilters = Boolean(search || category || model);

  if (promptsApi.error && (!initialPrompts || !promptsApi.data || promptsApi.errorStatus !== 0 && (promptsApi.errorStatus ?? 0) < 500)) return <ApiErrorNotice message={promptsApi.error} onRetry={promptsApi.reload} />;

  return (
    <div className="space-y-4">
      {promptsApi.error && <ApiErrorNotice message={promptsApi.error} onRetry={promptsApi.reload} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-ink">{categories.find(c => c.slug === category)?.name ?? t("AxlyApp.explore")}</h1>
          <p className="text-sm text-subtle">{t("ExploreView.the.team.s.prompt.library.search.filter.copy")}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowFilters(!showFilters)}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[13px] cursor-pointer transition-colors",
              showFilters ? "border-brand text-brand" : "border-line text-subtle hover:text-ink",
            )}
          >
            <SlidersHorizontal size={14} /> {t("ExploreView.filters")}
          </button>
          <div className="flex overflow-hidden rounded-lg border border-line">
            <button
              onClick={() => setView("grid")}
              aria-label={t("ExploreView.grid.view")}
              className={cn("h-9 w-9 cursor-pointer transition-colors", view === "grid" ? "bg-brand text-white" : "text-subtle hover:text-ink")}
            >
              <LayoutGrid size={15} className="mx-auto" />
            </button>
            <button
              onClick={() => setView("list")}
              aria-label={t("ExploreView.list.view")}
              className={cn("h-9 w-9 cursor-pointer transition-colors", view === "list" ? "bg-brand text-white" : "text-subtle hover:text-ink")}
            >
              <List size={15} className="mx-auto" />
            </button>
          </div>
        </div>
      </div>

      {/* search bar */}
      <div className="relative">
        <Search size={16} aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-subtle" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("ExploreView.search.titles.descriptions.content.tags.authors")}
          className="input h-10 pl-10 pr-9"
        />
        {search && (
          <button
            onClick={() => setSearch("")}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-subtle hover:text-ink cursor-pointer"
            aria-label={t("ExploreView.clear.search")}
          >
            <X size={14} />
          </button>
        )}
      </div>

      {showFilters && (
        <div className="grid gap-3 rounded-xl border border-line bg-panel p-4 anim-fade-up md:grid-cols-2">
          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-subtle">{t("ExploreView.sort.by")}</p>
            <div className="flex flex-wrap gap-1.5">
              {([
                ["popular", t("ExploreView.popular")],
                ["newest", t("ExploreView.newest")],
                ["rating", t("ExploreView.rating")],
                ["copies", t("ExploreView.copies")],
              ] as const).map(([s, label]) => (
                <button
                  key={s}
                  onClick={() => setSort(s)}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-[12px] font-medium cursor-pointer transition-colors",
                    sort === s ? "bg-brand text-white" : "bg-[var(--axly-elevated)] text-subtle hover:text-ink",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-subtle">{t("ExploreView.model")}</p>
            <select value={model} onChange={(e) => setModel(e.target.value)} className="input h-9">
              <option value="">{t("ExploreView.all.models")}</option>
              <option value="Any model">{tModel("Any model")}</option>
              {(modelsApi.data?.models ?? []).map((m) => (
                <option key={m.id} value={m.name}>{m.name}</option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* categories */}
      <div className="flex flex-wrap gap-1.5">
        <CategoryPill
          href={workspacePagePath("/explore", lang)}
          name={t("BadgeCollection.all")}
          icon={LucideIcons.Sparkles}
          count={categories.reduce((a, c) => a + c.promptCount, 0)}
          active={category === null}
          onClick={() => selectCategory(null)}
        />
        {categories.map((c) => {
          const Icon = ICONS[c.icon] ?? LucideIcons.Sparkles;
          return (
            <CategoryPill
              key={c.id}
              href={workspacePagePath(`/explore/${encodeURIComponent(c.slug)}`, lang)}
            name={c.name}
              icon={Icon}
              count={c.promptCount}
              active={category === c.slug}
              onClick={() => selectCategory(c.slug)}
            />
          );
        })}
      </div>

      {/* results */}
      <div id="explore-results" className="scroll-mt-28" aria-live="polite" role="status">
        {!loading && pagination && <p className="text-sm text-subtle">{t('ExploreView.pagination.results', { start: pagination.total ? (pagination.page - 1) * pagination.pageSize + 1 : 0, end: Math.min(pagination.page * pagination.pageSize, pagination.total), total: pagination.total })}</p>}
      </div>
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-52 animate-pulse rounded-xl border border-line bg-panel" />
          ))}
        </div>
      ) : results.length === 0 ? (
        <EmptyState
          variant={hasFilters ? "sleep" : "empty"}
          title={hasFilters ? t("ExploreView.no.prompts.match.your.filters") : t("ExploreView.the.library.is.waiting.for.its.first.prompt")}
          hint={
            hasFilters
              ? t("ExploreView.try.broadening.your.search.or.remove.a.filter")
              : t("ExploreView.be.the.one.who.starts.the.knowledge.hub")
          }
          action={
            hasFilters ? (
              <Button
                variant="outline"
                onClick={() => {
                  setSearch("");
                  selectCategory(null);
                  setModel("");
                }}
              >
                {t("ExploreView.clear.all.filters")}
              </Button>
            ) : undefined
          }
        />
      ) : view === "grid" ? (
        <div className="grid auto-rows-fr gap-4 md:grid-cols-2 lg:grid-cols-3">
          {results.map((p) => (
            <PromptCard key={p.id} prompt={p} onOpen={onOpenPrompt} signedIn={signedIn} onSignIn={onSignIn} />
          ))}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line bg-panel">
          {results.map((p) => (
            <PromptRow key={p.id} prompt={p} onOpen={onOpenPrompt} />
          ))}
        </div>
      )}
      {!loading && pagination && pagination.totalPages > 1 && (
        <nav aria-label={t('ExploreView.pagination.label')} className="flex flex-wrap items-center justify-center gap-2 pt-3">
          <Button variant="outline" disabled={pagination.page === 1} onClick={() => changePage(pagination.page - 1)} aria-label={t('ExploreView.pagination.previous')}><ChevronLeft size={16} /><span className="hidden sm:inline">{t('ExploreView.pagination.previous')}</span></Button>
          {paginationItems(pagination.page, pagination.totalPages).map((item, index) => item === 'gap' ? <span key={`gap-${index}`} className="px-1 text-subtle" aria-hidden>…</span> : (
            <button key={item} type="button" aria-current={item === pagination.page ? 'page' : undefined} aria-label={t('ExploreView.pagination.page', { page: item })} onClick={() => changePage(item)} className={cn('h-10 min-w-10 rounded-lg border px-2 text-sm font-semibold transition-colors', item === pagination.page ? 'border-brand bg-brand text-white' : 'border-line bg-panel text-ink hover:border-brand')}>{item}</button>
          ))}
          <Button variant="outline" disabled={pagination.page === pagination.totalPages} onClick={() => changePage(pagination.page + 1)} aria-label={t('ExploreView.pagination.next')}><span className="hidden sm:inline">{t('ExploreView.pagination.next')}</span><ChevronRight size={16} /></Button>
        </nav>
      )}
    </div>
  );
}
