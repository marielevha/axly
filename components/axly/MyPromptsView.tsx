"use client";
import { translate } from "@/lib/translations";

import { PromptImport } from './PromptImport';
import { PaginationControls } from './PaginationControls';
import { useSessionViewState } from '@/lib/use-session-view-state';
import { useListPage } from '@/lib/use-list-page';
import type { Pagination } from '@/lib/pagination';
import { ApiErrorNotice } from "@/components/axly/ApiErrorNotice";

import { useState } from "react";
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
  const [tab, setTab] = useSessionViewState<Tab>('mine-tab', 'published', value => ['published','draft','archived','trash'].includes(String(value)) ? value as Tab : null);
  const [page, setPage] = useListPage('mine', tab);
  const { t, lang } = useI18n();
  const { data, loading, reload, error: loadError } = useApi<{ prompts: Prompt[]; pagination?: Pagination; counts?: Record<string, number> }>(`/api/prompts?scope=mine&status=${tab}&page=${page}`);
  const [confirmDelete, setConfirmDelete] = useState<Prompt | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const prompts = data?.prompts ?? [];

  async function setAction(p: Prompt, action: "publish" | "archive" | "restore") {
    setBusyId(p.id);
    try {
      const status = action === "publish" ? "published" : action === "archive" ? "archived" : "draft";
      await apiSend(`/api/prompts/${p.id}`, "PATCH", { status, revision: p.revision });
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
        title: `${p.title} ${t("MyPromptsView.copy")}`,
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
        title={t("MyPromptsView.sign.in.to.see.your.prompts")}
        hint={t("MyPromptsView.your.drafts.published.prompts.and.archive.live.here")}
      />
    );
  }

  const TABS: { key: Tab; label: string; icon: React.ElementType }[] = [
    { key: "published", label: t("MyPromptsView.published"), icon: Rocket },
    { key: "draft", label: t("MyPromptsView.drafts"), icon: FileEdit },
    { key: "archived", label: t("MyPromptsView.archived"), icon: Archive },
    { key: 'trash', label: t("CollectionsView.trash"), icon: Trash2 },
  ];

  if (loadError) return <ApiErrorNotice message={loadError} onRetry={reload} />;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-xl font-bold tracking-tight text-ink">{t("AxlyApp.the.lab")}</h1>
        <p className="text-sm text-subtle">{t("MyPromptsView.your.drafts.publications.and.archive.with.version.history")}</p>
      </div>

      <PromptImport onImported={() => { setTab("draft"); setPage(1); void reload(); onChanged(); }} />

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
              {data?.counts?.[tb.key] ?? 0}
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
          title={tab === "draft" ? t("MyPromptsView.no.drafts.yet") : tab === "archived" ? t("MyPromptsView.nothing.archived") : t("MyPromptsView.you.haven.t.published.yet")}
          hint={t("MyPromptsView.craft.a.prompt.save.it.as.a.draft")}
        />
      ) : (
        <div className="space-y-3">
          {prompts.map((p) => (
            <Card key={p.id} className="flex flex-wrap items-center gap-3 p-4">
              <div className="min-w-0 flex-1 cursor-pointer" onClick={() => onOpenPrompt(p.id)}>
                <div className="flex items-center gap-2">
                  <h3 className="truncate font-medium text-ink">{p.title}</h3>
                  {p.status === "draft" && (
                    <span className="rounded bg-[var(--axly-elevated)] px-1.5 py-0.5 text-[10px] text-subtle">{t("MyPromptsView.draft")}</span>
                  )}
                  {p.status === "archived" && (
                    <span className="rounded bg-[var(--axly-elevated)] px-1.5 py-0.5 text-[10px] text-subtle">{t("MyPromptsView.archived.704c7d")}</span>
                  )}
                </div>
                <p className="mt-0.5 truncate text-xs text-subtle">
                  {p.categoryName} · {timeAgo(p.createdAt)} · {p.copyCount} {translate(lang, "AnalyticsView.copies")}</p>
              </div>
              <StarRating value={p.avgRating} count={p.reviewCount} />
              <div className="flex items-center gap-1.5">
                {busyId === p.id && <Loader2 size={14} className="animate-spin text-subtle" />}
                {p.status === "draft" && (
                  <Button size="sm" variant="outline" onClick={() => setAction(p, "publish")}>
                    <Rocket size={13} /> {t("MyPromptsView.publish")}
                  </Button>
                )}
                {p.status === "published" && (
                  <Button size="sm" variant="ghost" onClick={() => setAction(p, "archive")}>
                    <Archive size={13} /> {t("MyPromptsView.archive")}
                  </Button>
                )}
                {p.status === "archived" && (
                  <Button size="sm" variant="outline" onClick={() => setAction(p, "restore")}>
                    {t("MyPromptsView.restore")}
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => duplicate(p)} title={t("MyPromptsView.duplicate.as.draft")}>
                  <CopyIcon size={13} />
                </Button>
                <Button size="sm" variant="ghost" onClick={() => onEdit(p)} title={t("common.edit")}>
                  <Edit3 size={13} />
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(p)} title={t("common.delete")}>
                  <Trash2 size={13} className="text-bad" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {tab !== 'trash' && <PaginationControls pagination={data?.pagination} label={t("AxlyApp.the.lab")} onPage={setPage} loading={loading} />}

      {/* delete confirm */}
      <Modal open={confirmDelete !== null} onClose={() => setConfirmDelete(null)}>
        <div className="p-6">
          <h3 className="font-display text-lg font-semibold text-ink">{t("MyPromptsView.move.this.prompt.to.trash")}</h3>
          <p className="mt-1.5 text-sm text-subtle">
            {t("MyPromptsView.will.be.hidden.its.reviews.comments.and.versions", { title: confirmDelete?.title })}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmDelete(null)}>{t("common.cancel")}</Button>
            <Button
              className="bg-bad hover:brightness-110"
              onClick={() => remove()}
              disabled={busyId !== null}
            >
              {busyId ? <Loader2 size={14} className="animate-spin" /> : null} {t("CollectionsView.move.to.trash")}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
