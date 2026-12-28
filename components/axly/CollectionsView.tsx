"use client";
import { useListPage } from '@/lib/use-list-page';
import { PaginationControls } from './PaginationControls';
import type { Pagination } from '@/lib/pagination';
import { translate } from "@/lib/translations";

import { ApiErrorNotice } from "@/components/axly/ApiErrorNotice";


import { useState } from "react";
import { FolderPlus, Plus, Users, Lock, Trash2, X, Search, Loader2 } from "lucide-react";
import { apiSend, useApi } from "@/lib/client";
import { useI18n } from "@/lib/i18n";
import type { Collection, Prompt } from "@/lib/types";
import { Button, Card, EmptyState, Modal, timeAgo } from "@/components/axly/ui";
import { cn } from "@/lib/utils";
import { TrashView } from '@/components/axly/TrashView';

export function CollectionsView({
  signedIn,
  onSignIn,
  onOpenPrompt,
  onChanged,
  embedded = false,
}: {
  signedIn: boolean;
  onSignIn: () => void;
  onOpenPrompt: (id: string) => void;
  onChanged: () => void;
  embedded?: boolean;
}) {
  const [page, setPage] = useListPage('collections');
  const { data, loading, reload, error: loadError } = useApi<{ collections: Collection[]; pagination?: Pagination }>(`/api/collections?page=${page}`);
  const [revision, setRevision] = useState(0);
  const { t, lang } = useI18n();
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isShared, setIsShared] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showTrash, setShowTrash] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Collection | null>(null);
  const [deleting, setDeleting] = useState(false);

  // add-prompt modal state
  const [addTo, setAddTo] = useState<Collection | null>(null);
  const [search, setSearch] = useState("");
  const [pickerPage, setPickerPage] = useListPage('collection-picker', `${addTo?.id}:${search}`);
  const picker = useApi<{ prompts: Prompt[]; includedIds: string[]; pagination?: Pagination }>(addTo ? `/api/collections/${addTo.id}?${new URLSearchParams({ mode:'picker', search, page:String(pickerPage) })}` : null);
  const allPrompts = picker.data?.prompts ?? [];
  const searchLoading = picker.loading;

  async function create() {
    if (!name.trim()) {
      setError(t("CollectionsView.give.your.collection.a.name"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiSend("/api/collections", "POST", { name, description, isShared });
      setCreateOpen(false);
      setName("");
      setDescription("");
      await reload();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("CollectionsView.could.not.create.the.collection"));
    } finally {
      setSaving(false);
    }
  }

  async function togglePrompt(col: Collection, promptId: string, inCollection: boolean) {
    try {
    await apiSend(`/api/collections/${col.id}`, "POST", {
      promptId,
      action: inCollection ? "remove" : "add",
    });
    await reload();
    setRevision(v => v + 1);
    await picker.refresh();
    } catch { /* Action feedback is displayed by apiSend. */ }
  }

  async function removeCollection(col: Collection) {
    if (deleting || !col.canDelete) return;
    setDeleting(true);
    try {
    await apiSend(`/api/collections/${col.id}`, "DELETE");
    setConfirmDelete(null);
    await reload();
    onChanged();
    } catch { /* Keep the collection visible when deletion fails. */ }
    finally { setDeleting(false); }
  }

  const collections = data?.collections ?? [];
  const mine = collections;

  if (loadError) return <ApiErrorNotice message={loadError} onRetry={reload} />;

  return (
    <div className="space-y-4">
      {signedIn && <div className="flex justify-end"><Button variant="ghost" size="sm" onClick={() => setShowTrash(v => !v)}><Trash2 size={14} />{showTrash ? t("CollectionsView.back.to.collections") : t("CollectionsView.trash")}</Button></div>}
      {showTrash ? <TrashView onRestored={() => { void reload(); onChanged(); }} /> : <>
      {!embedded && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-ink">{t("CollectionsView.collections")}</h1>
            <p className="text-sm text-subtle">{t("CollectionsView.curate.prompts.into.themed.kits.private.or.shared")}</p>
          </div>
          {signedIn && (
            <Button onClick={() => setCreateOpen(true)}>
              <FolderPlus size={15} /> {t("CollectionsView.new.collection")}
            </Button>
          )}
        </div>
      )}

      {!signedIn ? (
        <EmptyState
          variant="sleep"
          title={t("CollectionsView.sign.in.to.build.collections")}
          hint={t("CollectionsView.group.your.favorite.prompts.into.reusable.kits")}
          action={<Button onClick={onSignIn}>{t("AxlyApp.sign.in")}</Button>}
        />
      ) : loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="h-32 animate-pulse rounded-xl border border-line bg-panel" />
          ))}
        </div>
      ) : mine.length === 0 ? (
        <EmptyState
          variant="empty"
          title={t("CollectionsView.no.collections.yet")}
          hint={t("CollectionsView.create.a.collection.to.bundle.prompts.e.g")}
          action={<Button onClick={() => setCreateOpen(true)}><Plus size={15} /> {t("CollectionsView.new.collection")}</Button>}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {mine.map((c) => {

            return (
              <Card key={c.id} className="flex flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display font-semibold text-ink">{c.name}</h3>
                    <p className="mt-0.5 text-xs text-subtle">{c.description || t("CollectionsView.no.description")}</p>
                  </div>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                      c.isShared ? "bg-brand/10 text-brand" : "bg-[var(--axly-elevated)] text-subtle",
                    )}
                  >
                    {c.isShared ? <Users size={10} /> : <Lock size={10} />}
                    {c.isShared ? t("CollectionsView.shared") : t("CollectionsView.private")}
                  </span>
                </div>

                <CollectionContents collection={c} revision={revision} onOpenPrompt={onOpenPrompt} onRemove={id => togglePrompt(c,id,true)} />

                <div className="mt-auto flex items-center justify-between border-t border-line pt-3 text-[11px] text-subtle">
                  <span>{c.promptCount} {" "}{translate(lang, "DashboardView.prompt")}{c.promptCount !== 1 ? "s" : ""} · {timeAgo(c.createdAt)}</span>
                  <span className="flex items-center gap-1">
                    <Button size="sm" variant="outline" onClick={() => setAddTo(c)}>
                      <Plus size={13} /> {t("CollectionsView.add.prompt")}
                    </Button>
                    {c.canDelete && <button
                      onClick={() => setConfirmDelete(c)}
                      className="rounded-lg p-1.5 text-subtle hover:text-bad cursor-pointer"
                      aria-label={t("CollectionsView.delete.collection")}
                    >
                      <Trash2 size={14} />
                    </button>}
                  </span>
                </div>

              </Card>
            );
          })}
        </div>
      )}

      <PaginationControls pagination={data?.pagination} label={t("CollectionsView.collections")} onPage={setPage} loading={loading} />
      {/* create modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)}>
        <div className="p-6">
          <h3 className="font-display text-lg font-semibold text-ink">{t("CollectionsView.new.collection")}</h3>
          <div className="mt-4 space-y-3">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("CollectionsView.collection.name.e.g.client.onboarding.kit")}
              maxLength={80}
              className="input"
              autoFocus
            />
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t("CollectionsView.what.is.it.for.optional")}
              maxLength={300}
              className="input"
            />
            <div className="flex gap-2">
              {[
                { key: true, label: t("CollectionsView.shared.with.team"), icon: Users },
                { key: false, label: t("CollectionsView.private.to.me"), icon: Lock },
              ].map((opt) => (
                <button
                  key={String(opt.key)}
                  onClick={() => setIsShared(opt.key)}
                  className={cn(
                    "inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border text-[13px] font-medium cursor-pointer transition-colors",
                    isShared === opt.key ? "border-brand bg-brand/10 text-brand" : "border-line text-subtle hover:text-ink",
                  )}
                >
                  <opt.icon size={14} /> {opt.label}
                </button>
              ))}
            </div>
            {error && <p className="text-[13px] text-bad">{error}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="ghost" onClick={() => setCreateOpen(false)}>{t("common.cancel")}</Button>
              <Button onClick={create} disabled={saving}>
                {saving ? <Loader2 size={14} className="animate-spin" /> : null} {t("common.create")}
              </Button>
            </div>
          </div>
        </div>
      </Modal>

      {/* add prompt modal */}
      <Modal open={addTo !== null} onClose={() => setAddTo(null)}>
        <div className="p-6">
          <h3 className="font-display text-lg font-semibold text-ink">
            {t("CollectionsView.add.a.prompt.to", { name: addTo?.name })}
          </h3>
          <div className="relative mt-3">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-subtle" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("CollectionsView.search.the.library")}
              className="input h-10 pl-9"
              autoFocus
            />
          </div>
          {picker.error && <ApiErrorNotice message={picker.error} onRetry={picker.reload} />}
          <div className="mt-3 max-h-64 space-y-1 overflow-y-auto">
            {searchLoading && <p className="py-4 text-center text-sm text-subtle"><Loader2 size={16} className="mx-auto animate-spin" /></p>}
            {!searchLoading && allPrompts.map((p) => {
              const inCol = picker.data?.includedIds.includes(p.id) ?? false;
              return (
                <button
                  key={p.id}
                  onClick={() => addTo && togglePrompt(addTo, p.id, inCol)}
                  className="flex w-full items-center justify-between rounded-lg border border-line px-3 py-2 text-left text-[13px] cursor-pointer transition-colors hover:border-brand/40"
                >
                  <span className="truncate text-ink">{p.title}</span>
                  <span className={cn("text-[11px] font-medium", inCol ? "text-brand" : "text-subtle")}>
                    {inCol ? t("CollectionsView.in.collection") : t("CollectionsView.add")}
                  </span>
                </button>
              );
            })}
          </div>
          <PaginationControls pagination={picker.data?.pagination} onPage={setPickerPage} loading={searchLoading} compact />
        </div>
      </Modal>

      </>}
      <Modal open={!!confirmDelete} onClose={() => { if (!deleting) setConfirmDelete(null); }}><div className="space-y-4 p-6"><h3 className="font-display text-lg font-semibold text-ink">{t("CollectionsView.move.this.collection.to.trash")}</h3><p className="break-words text-sm text-ink">{confirmDelete?.name}</p><p className="text-sm text-subtle">{t("CollectionsView.its.associations.will.be.preserved.for.restoration.the")}</p><div className="flex justify-end gap-2"><Button variant="ghost" disabled={deleting} onClick={() => setConfirmDelete(null)}>{t("common.cancel")}</Button><Button disabled={deleting} onClick={() => { if (confirmDelete) void removeCollection(confirmDelete); }}>{deleting && <Loader2 size={14} className="animate-spin" />}{t("CollectionsView.move.to.trash")}</Button></div></div></Modal>
    </div>
  );
}

function CollectionContents({ collection, revision, onOpenPrompt, onRemove }: { collection: Collection; revision: number; onOpenPrompt: (id:string)=>void; onRemove:(id:string)=>void }) {
  const { t } = useI18n();
  const [page, setPage] = useListPage(`collection:${collection.id}`);
  const api = useApi<{prompts:{id:string;title:string}[];pagination?:Pagination}>(`/api/collections/${collection.id}?page=${page}`, [revision]);
  return <div>{api.error ? <ApiErrorNotice message={api.error} onRetry={api.reload} /> : <>
    <div className="flex flex-wrap gap-1.5">{!api.loading && !api.data?.prompts.length && <span className="text-xs text-subtle">{t('CollectionsView.empty.add.prompts')}</span>}
    {api.data?.prompts.map(p=><span key={p.id} className="inline-flex max-w-full items-center gap-1 rounded-md bg-[var(--axly-elevated)] px-2 py-1 text-[11px] text-subtle"><button className="truncate text-left hover:text-brand" onClick={()=>onOpenPrompt(p.id)}>{p.title}</button><button aria-label={t('CollectionsView.remove',{title:p.title})} onClick={()=>onRemove(p.id)}><X size={10}/></button></span>)}</div>
    <PaginationControls pagination={api.data?.pagination} label={collection.name} onPage={setPage} loading={api.loading} compact />
  </>}</div>;
}
