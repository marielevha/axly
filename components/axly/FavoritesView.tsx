"use client";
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
  const { data, loading, error: loadError, reload: retryLoad } = useApi<{ prompts: Prompt[] }>("/api/prompts?scope=favorites");

  if (loadError) return <ApiErrorNotice message={loadError} onRetry={retryLoad} />;

  return (
    <div className="space-y-4">
      {!embedded && (
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-ink">{t("Favoris", "Favorites")}</h1>
          <p className="text-sm text-subtle">{t("Les prompts que vous utilisez encore et encore.", "The prompts you reach for again and again.")}</p>
        </div>
      )}

      {!signedIn ? (
        <EmptyState
          variant="sleep"
          title={t("Connectez-vous pour enregistrer des favoris", "Sign in to save favorites")}
          hint={t("Touchez le marque-page sur un prompt pour l'avoir à un clic.", "Tap the bookmark on any prompt to keep it one click away.")}
          action={<Button onClick={onSignIn}>{t("Se connecter", "Sign in")}</Button>}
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
          title={t("Pas encore de favoris", "No favorites yet")}
          hint={t("Marquez les prompts que vous copiez le plus — ils vivront ici.", "Bookmark the prompts you copy most — they'll live here.")}
          action={<Button onClick={onExplore}>{t("Explorer les prompts", "Explore prompts")}</Button>}
        />
      ) : (
        <div className="grid auto-rows-fr gap-4 md:grid-cols-2 lg:grid-cols-3">
          {(data?.prompts ?? []).map((p) => (
            <PromptCard key={p.id} prompt={p} onOpen={onOpenPrompt} signedIn={signedIn} onSignIn={onSignIn} />
          ))}
        </div>
      )}
    </div>
  );
}
