"use client";
import { PaginationControls } from './PaginationControls';
import { useListPage } from '@/lib/use-list-page';
import type { Pagination } from '@/lib/pagination';
import { ApiErrorNotice } from "@/components/axly/ApiErrorNotice";

import { useApi } from "@/lib/client";
import { useI18n } from "@/lib/i18n";
import type { Prompt } from "@/lib/types";
import { PromptCard } from "@/components/axly/PromptCard";
import { EmptyState, Button } from "@/components/axly/ui";

export function FavoritesView({
  onOpenPrompt,
  signedIn,
  onSignIn,
  onExplore,
  embedded = false,
}: {
  onOpenPrompt: (id: string) => void;
  signedIn: boolean;
  onSignIn: () => void;
  onExplore: () => void;
  embedded?: boolean;
}) {
  const { t } = useI18n();
  const [page, setPage] = useListPage('favorites');
  const { data, loading, error: loadError, reload: retryLoad } = useApi<{ prompts: Prompt[]; pagination?: Pagination }>(`/api/prompts?scope=favorites&page=${page}`);

  if (loadError) return <ApiErrorNotice message={loadError} onRetry={retryLoad} />;

  return (
    <div className="space-y-4">
      {!embedded && (
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-ink">{t("FavoritesView.favorites")}</h1>
          <p className="text-sm text-subtle">{t("FavoritesView.the.prompts.you.reach.for.again.and.again")}</p>
        </div>
      )}

      {!signedIn ? (
        <EmptyState
          variant="sleep"
          title={t("FavoritesView.sign.in.to.save.favorites")}
          hint={t("FavoritesView.tap.the.bookmark.on.any.prompt.to.keep")}
          action={<Button onClick={onSignIn}>{t("AxlyApp.sign.in")}</Button>}
        />
      ) : loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-52 animate-pulse rounded-xl border border-line bg-panel" />
          ))}
        </div>
      ) : (data?.prompts ?? []).length === 0 ? (
        <EmptyState
          variant="empty"
          title={t("FavoritesView.no.favorites.yet")}
          hint={t("FavoritesView.bookmark.the.prompts.you.copy.most.they.ll")}
          action={<Button onClick={onExplore}>{t("FavoritesView.explore.prompts")}</Button>}
        />
      ) : (
        <div className="grid auto-rows-fr gap-4 md:grid-cols-2 lg:grid-cols-3">
          {(data?.prompts ?? []).map((p) => (
            <PromptCard key={p.id} prompt={p} onOpen={onOpenPrompt} signedIn={signedIn} onSignIn={onSignIn} />
          ))}
        </div>
      )}
      {signedIn && <PaginationControls pagination={data?.pagination} label={t("FavoritesView.favorites")} onPage={setPage} loading={loading} />}
    </div>
  );
}
