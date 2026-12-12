"use client";
import { ApiErrorNotice } from "@/components/axly/ApiErrorNotice";

import { useMemo, useState } from "react";
import { Rocket, FileEdit, Archive, Trash2, Copy as CopyIcon, Edit3, Loader2 } from "lucide-react";
import { apiSend, useApi } from "@/lib/client";
import { useI18n } from "@/lib/i18n";
import type { Prompt } from "@/lib/types";
import { Button, Card, EmptyState, StarRating, Modal, timeAgo } from "@/components/axly/ui";
import { cn } from "@/lib/utils";
import { TrashView } from '@/components/axly/TrashView';

type Tab = "published" | "draft" | "archived" | 'trash';

export function MyPromptsView({
  meEmail,
  onEdit,
  onOpenPrompt,
  onChanged,
}: {
  meEmail: string | null;
  onEdit: (prompt: Prompt) => void;
  onOpenPrompt: (id: string) => void;
  onChanged: () => void;
}) {
  const [tab, setTab] = useState<Tab>("published");
  const { t } = useI18n();
  const { data, loading, reload, error: loadError } = useApi<{ prompts: Prompt[] }>(`/api/prompts?scope=mine`);
  const [confirmDelete, setConfirmDelete] = useState<Prompt | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const prompts = useMemo(() => {
    const all = data?.prompts ?? [];
    if (tab === "published") return all.filter((p) => p.status === "published");
    if (tab === "draft") return all.filter((p) => p.status === "draft");
    return all.filter((p) => p.status === "archived");
  }, [data, tab]);

  async function setAction(p: Prompt, action: "publish" | "archive" | "restore") {
    setBusyId(p.id);
    try {
      const status = action === "publish" ? "published" : action === "archive" ? "archived" : "draft";
      await apiSend(`/api/prompts/${p.id}`, "PATCH", { status });
      await reload();
      onChanged();
    } catch {
      // The shared action notification explains the failure; keep the current form/state.
    } finally {
      setBusyId(null);
    }
  }

  async function duplicate(p: Prompt) {
    setBusyId(p.id);
    try {
      await apiSend("/api/prompts", "POST", {
        title: `${p.title} ${t("(copie)", "(copy)")}`,
        description: p.description,
        body: p.body,
        categoryId: p.categoryId,
        tags: p.tags,
        aiModel: p.aiModel,
        difficulty: p.difficulty,
        visibility: p.visibility,
        status: "draft",
      });
      await reload();
      onChanged();
    } catch {
      // The shared action notification explains the failure; keep the current form/state.
    } finally {
      setBusyId(null);
    }
  }

  async function remove() {
    if (!confirmDelete) return;
    setBusyId(confirmDelete.id);
    try {
      await apiSend(`/api/prompts/${confirmDelete.id}`, "DELETE");
      setConfirmDelete(null);
      await reload();
      onChanged();
    } catch {
      // The shared action notification explains the failure; keep the current form/state.
    } finally {
      setBusyId(null);
    }
  }

  if (!meEmail) {
    return (
      <EmptyState
        variant="sleep"
        title={t("Connectez-vous pour voir vos prompts", "Sign in to see your prompts")}
        hint={t("Vos brouillons, prompts publiés et archives se trouvent ici.", "Your drafts, published prompts and archive live here.")}
      />
    );
  }

  const TABS: { key: Tab; label: string; icon: React.ElementType }[] = [
    { key: "published", label: t("Publiés", "Published"), icon: Rocket },
    { key: "draft", label: t("Brouillons", "Drafts"), icon: FileEdit },
    { key: "archived", label: t("Archivés", "Archived"), icon: Archive },
    { key: 'trash', label: t('Corbeille', 'Trash'), icon: Trash2 },
  ];

  if (loadError) return <ApiErrorNotice message={loadError} onRetry={reload} />;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-xl font-bold tracking-tight text-ink">{t("Le Labo", "The Lab")}</h1>
        <p className="text-sm text-subtle">{t("Vos brouillons, publications et archives — avec l'historique des versions.", "Your drafts, publications and archive — with version history.")}</p>
      </div>

      <div className="flex max-w-full overflow-x-auto rounded-lg border border-line w-fit">
        {TABS.map((tb) => (
          <button
            key={tb.key}
            onClick={() => setTab(tb.key)}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 px-3 text-[13px] font-medium cursor-pointer transition-colors",
              tab === tb.key ? "bg-brand text-white" : "text-subtle hover:text-ink",
            )}
          >
            <tb.icon size={14} /> {tb.label}
            {tb.key !== 'trash' && <span className="tabular-nums">
              {tb.key === "published"
                ? (data?.prompts ?? []).filter((p) => p.status === "published").length
                : tb.key === "draft"
                  ? (data?.prompts ?? []).filter((p) => p.status === "draft").length
                  : (data?.prompts ?? []).filter((p) => p.status === "archived").length}
            </span>}
          </button>
        ))}
      </div>

      {tab === 'trash' ? <TrashView onRestored={() => { void reload(); onChanged(); }} /> : loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl border border-line bg-panel" />
          ))}
        </div>
      ) : prompts.length === 0 ? (
        <EmptyState
          variant="spark"
          title={tab === "draft" ? t("Aucun brouillon pour l'instant", "No drafts yet") : tab === "archived" ? t("Rien d'archivé", "Nothing archived") : t("Vous n'avez encore rien publié", "You haven't published yet")}
          hint={t("Rédigez un prompt, enregistrez-le en brouillon, et publiez-le quand il est prêt.", "Craft a prompt, save it as a draft, and publish it when it's ready.")}
        />
      ) : (
        <div className="space-y-3">
          {prompts.map((p) => (
            <Card key={p.id} className="flex flex-wrap items-center gap-3 p-4">
              <div className="min-w-0 flex-1 cursor-pointer" onClick={() => onOpenPrompt(p.id)}>
                <div className="flex items-center gap-2">
                  <h3 className="truncate font-medium text-ink">{p.title}</h3>
                  {p.status === "draft" && (
                    <span className="rounded bg-[var(--axly-elevated)] px-1.5 py-0.5 text-[10px] text-subtle">{t("BROUILLON", "DRAFT")}</span>
                  )}
                  {p.status === "archived" && (
                    <span className="rounded bg-[var(--axly-elevated)] px-1.5 py-0.5 text-[10px] text-subtle">{t("ARCHIVÉ", "ARCHIVED")}</span>
                  )}
                </div>
                <p className="mt-0.5 truncate text-xs text-subtle">
                  {p.categoryName} · {timeAgo(p.createdAt)} · {p.copyCount} copies
                </p>
              </div>
              <StarRating value={p.avgRating} count={p.reviewCount} />
              <div className="flex items-center gap-1.5">
                {busyId === p.id && <Loader2 size={14} className="animate-spin text-subtle" />}
                {p.status === "draft" && (
                  <Button size="sm" variant="outline" onClick={() => setAction(p, "publish")}>
                    <Rocket size={13} /> {t("Publier", "Publish")}
                  </Button>
                )}
                {p.status === "published" && (
                  <Button size="sm" variant="ghost" onClick={() => setAction(p, "archive")}>
                    <Archive size={13} /> {t("Archiver", "Archive")}
                  </Button>
                )}
                {p.status === "archived" && (
                  <Button size="sm" variant="outline" onClick={() => setAction(p, "restore")}>
                    {t("Restaurer", "Restore")}
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => duplicate(p)} title={t("Dupliquer en brouillon", "Duplicate as draft")}>
                  <CopyIcon size={13} />
                </Button>
                <Button size="sm" variant="ghost" onClick={() => onEdit(p)} title={t("Modifier", "Edit")}>
                  <Edit3 size={13} />
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(p)} title={t("Supprimer", "Delete")}>
                  <Trash2 size={13} className="text-bad" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* delete confirm */}
      <Modal open={confirmDelete !== null} onClose={() => setConfirmDelete(null)}>
        <div className="p-6">
          <h3 className="font-display text-lg font-semibold text-ink">{t("Mettre ce prompt à la corbeille ?", "Move this prompt to trash?")}</h3>
          <p className="mt-1.5 text-sm text-subtle">
            {t(
              `« ${confirmDelete?.title} » sera masqué. Ses avis, commentaires et versions seront conservés pour une restauration.`,
              `“${confirmDelete?.title}” will be hidden. Its reviews, comments and versions will be preserved for restoration.`,
            )}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmDelete(null)}>{t("Annuler", "Cancel")}</Button>
            <Button
              className="bg-bad hover:brightness-110"
              onClick={() => remove()}
              disabled={busyId !== null}
            >
              {busyId ? <Loader2 size={14} className="animate-spin" /> : null} {t("Mettre à la corbeille", "Move to trash")}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
