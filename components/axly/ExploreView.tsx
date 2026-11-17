"use client";
import { scopedFetch } from '@/lib/workspace-client';


import { useEffect, useState } from "react";
import { Search, LayoutGrid, List, SlidersHorizontal, X } from "lucide-react";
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

export function ExploreView({
  onOpenPrompt,
  categories,
  onSignIn,
  signedIn,
  initialCategory = null,
}: {
  onOpenPrompt: (id: string) => void;
  categories: Category[];
  onSignIn: () => void;
  signedIn: boolean;
  initialCategory?: string | null;
}) {
  const { t } = useI18n();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string | null>(initialCategory);
  const [model, setModel] = useState<string>("");
  const modelsApi = useApi<{ models: AiModelItem[] }>("/api/ai-models");
  const [sort, setSort] = useState<"popular" | "newest" | "rating" | "copies">("popular");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [showFilters, setShowFilters] = useState(false);

  const [results, setResults] = useState<Prompt[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchDebounce, setSearchDebounce] = useState("");

  // debounce search
  useEffect(() => {
    const t = setTimeout(() => setSearchDebounce(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  // fetch on filter change
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams();
    if (searchDebounce) params.set("search", searchDebounce);
    if (category) params.set("category", category);
    if (model) params.set("model", model);
    params.set("sort", sort);
    scopedFetch(`/api/prompts?${params}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { prompts: Prompt[] }) => {
        if (!cancelled) {
          setResults(d.prompts ?? []);
          setLoading(false);
        }
      })
      .catch(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [searchDebounce, category, model, sort]);

  const hasFilters = Boolean(search || category || model);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-ink">{t("Explorer", "Explore")}</h1>
          <p className="text-sm text-subtle">{t("La bibliothèque de prompts de l'équipe — cherchez, filtrez, copiez, réutilisez.", "The team's prompt library — search, filter, copy, reuse.")}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowFilters(!showFilters)}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[13px] cursor-pointer transition-colors",
              showFilters ? "border-brand text-brand" : "border-line text-subtle hover:text-ink",
            )}
          >
            <SlidersHorizontal size={14} /> {t("Filtres", "Filters")}
          </button>
          <div className="flex overflow-hidden rounded-lg border border-line">
            <button
              onClick={() => setView("grid")}
              aria-label={t("Vue grille", "Grid view")}
              className={cn("h-9 w-9 cursor-pointer transition-colors", view === "grid" ? "bg-brand text-white" : "text-subtle hover:text-ink")}
            >
              <LayoutGrid size={15} className="mx-auto" />
            </button>
            <button
              onClick={() => setView("list")}
              aria-label={t("Vue liste", "List view")}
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
          placeholder={t("Cherchez dans les titres, descriptions, contenus, tags, auteurs…", "Search titles, descriptions, content, tags, authors…")}
          className="input h-10 pl-10 pr-9"
        />
        {search && (
          <button
            onClick={() => setSearch("")}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-subtle hover:text-ink cursor-pointer"
            aria-label={t("Effacer la recherche", "Clear search")}
          >
            <X size={14} />
          </button>
        )}
      </div>

      {showFilters && (
        <div className="grid gap-3 rounded-xl border border-line bg-panel p-4 anim-fade-up md:grid-cols-2">
          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-subtle">{t("Trier par", "Sort by")}</p>
            <div className="flex flex-wrap gap-1.5">
              {([
                ["popular", t("Populaires", "popular")],
                ["newest", t("Plus récents", "newest")],
                ["rating", t("Mieux notés", "rating")],
                ["copies", t("Plus copiés", "copies")],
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
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-subtle">{t("Modèle", "Model")}</p>
            <select value={model} onChange={(e) => setModel(e.target.value)} className="input h-9">
              <option value="">{t("Tous les modèles", "All models")}</option>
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
          name={t("Tous", "All")}
          icon={LucideIcons.Sparkles}
          count={categories.reduce((a, c) => a + c.promptCount, 0)}
          active={category === null}
          onClick={() => setCategory(null)}
        />
        {categories.map((c) => {
          const Icon = ICONS[c.icon] ?? LucideIcons.Sparkles;
          return (
            <CategoryPill
              key={c.id}
              name={c.name}
              icon={Icon}
              count={c.promptCount}
              active={category === c.slug}
              onClick={() => setCategory(category === c.slug ? null : c.slug)}
            />
          );
        })}
      </div>

      {/* results */}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-52 animate-pulse rounded-xl border border-line bg-panel" />
          ))}
        </div>
      ) : results.length === 0 ? (
        <EmptyState
          variant={hasFilters ? "sleep" : "empty"}
          title={hasFilters ? t("Aucun prompt ne correspond à vos filtres", "No prompts match your filters") : t("La bibliothèque attend son premier prompt", "The library is waiting for its first prompt")}
          hint={
            hasFilters
              ? t("Essayez d'élargir votre recherche — ou retirez un filtre.", "Try broadening your search — or remove a filter.")
              : t("Soyez celui ou celle qui lance le hub de connaissances. Votre équipe vous en remerciera.", "Be the one who starts the knowledge hub. Your team will thank you.")
          }
          action={
            hasFilters ? (
              <Button
                variant="outline"
                onClick={() => {
                  setSearch("");
                  setCategory(null);
                  setModel("");
                }}
              >
                {t("Effacer tous les filtres", "Clear all filters")}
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
    </div>
  );
}
