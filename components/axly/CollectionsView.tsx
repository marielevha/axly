"use client";
import { ApiErrorNotice } from "@/components/axly/ApiErrorNotice";
import { scopedFetch } from '@/lib/workspace-client';


import { useEffect, useState } from "react";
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
  const { data, loading, reload, error: loadError } = useApi<{ collections: Collection[] }>("/api/collections");
  const { t } = useI18n();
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
  const [allPrompts, setAllPrompts] = useState<Prompt[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);

  useEffect(() => {
    if (!addTo) return;
    let cancelled = false;
    setSearchLoading(true);
    const t = setTimeout(async () => {
      const res = await scopedFetch(`/api/prompts?${new URLSearchParams(search ? { search } : {})}`, { cache: "no-store" });
      if (res.ok && !cancelled) {
        const d = (await res.json()) as { prompts: Prompt[] };
        setAllPrompts(d.prompts);
      }
      if (!cancelled) setSearchLoading(false);
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [addTo, search]);

  async function create() {
    if (!name.trim()) {
      setError(t("Donnez un nom à votre collection.", "Give your collection a name."));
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
      setError(err instanceof Error ? err.message : t("Impossible de créer la collection.", "Could not create the collection."));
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
    } catch { /* Action feedback is displayed by apiSend. */ }
  }

  async function removeCollection(col: Collection) {
    if (deleting) return;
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
  const sharedByOthers = collections.filter((c) => c.isShared && c.ownerEmail !== "me");

  if (loadError) return <ApiErrorNotice message={loadError} onRetry={reload} />;

  return (
    <div className="space-y-4">
      {signedIn && <div className="flex justify-end"><Button variant="ghost" size="sm" onClick={() => setShowTrash(v => !v)}><Trash2 size={14} />{showTrash ? t('Retour aux collections', 'Back to collections') : t('Corbeille', 'Trash')}</Button></div>}
      {showTrash ? <TrashView onRestored={() => { void reload(); onChanged(); }} /> : <>
      {!embedded && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-ink">{t("Collections", "Collections")}</h1>
            <p className="text-sm text-subtle">{t("Regroupez des prompts en kits thématiques — privés ou partagés avec l'équipe.", "Curate prompts into themed kits — private or shared with the team.")}</p>
          </div>
          {signedIn && (
            <Button onClick={() => setCreateOpen(true)}>
              <FolderPlus size={15} /> {t("Nouvelle collection", "New collection")}
            </Button>
          )}
        </div>
      )}

      {!signedIn ? (
        <EmptyState
          variant="sleep"
          title={t("Connectez-vous pour créer des collections", "Sign in to build collections")}
          hint={t("Groupez vos prompts préférés en kits réutilisables.", "Group your favorite prompts into reusable kits.")}
          action={<Button onClick={onSignIn}>{t("Se connecter", "Sign in")}</Button>}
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
          title={t("Pas encore de collections", "No collections yet")}
          hint={t("Créez une collection pour regrouper des prompts — p. ex. « Rituel du lundi » ou « Kit d'onboarding client ».", "Create a collection to bundle prompts — e.g. “Monday rituals” or “Client onboarding kit”.")}
          action={<Button onClick={() => setCreateOpen(true)}><Plus size={15} /> {t("Nouvelle collection", "New collection")}</Button>}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {mine.map((c) => {
            const already = new Set(c.prompts.map((p) => p.id));
            return (
              <Card key={c.id} className="flex flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display font-semibold text-ink">{c.name}</h3>
                    <p className="mt-0.5 text-xs text-subtle">{c.description || t("Pas de description", "No description")}</p>
                  </div>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                      c.isShared ? "bg-brand/10 text-brand" : "bg-[var(--axly-elevated)] text-subtle",
                    )}
                  >
                    {c.isShared ? <Users size={10} /> : <Lock size={10} />}
                    {c.isShared ? t("Partagée", "Shared") : t("Privée", "Private")}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {c.prompts.length === 0 && <span className="text-xs text-subtle">{t("Vide — ajoutez des prompts.", "Empty — add prompts.")}</span>}
                  {c.prompts.map((p) => (
                    <span key={p.id} className="inline-flex items-center gap-1 rounded-md bg-[var(--axly-elevated)] px-2 py-1 text-[11px] text-subtle">
                      <button className="cursor-pointer hover:text-brand" onClick={() => onOpenPrompt(p.id)}>
                        {p.title}
                      </button>
                      <button
                        className="cursor-pointer hover:text-bad"
                        aria-label={t(`Retirer ${p.title}`, `Remove ${p.title}`)}
                        onClick={() => togglePrompt(c, p.id, true)}
                      >
                        <X size={10} />
                      </button>
                    </span>
                  ))}
                </div>

                <div className="mt-auto flex items-center justify-between border-t border-line pt-3 text-[11px] text-subtle">
                  <span>{c.promptCount} prompt{c.promptCount !== 1 ? "s" : ""} · {timeAgo(c.createdAt)}</span>
                  <span className="flex items-center gap-1">
                    <Button size="sm" variant="outline" onClick={() => setAddTo(c)}>
                      <Plus size={13} /> {t("Ajouter un prompt", "Add prompt")}
                    </Button>
                    <button
                      onClick={() => setConfirmDelete(c)}
                      className="rounded-lg p-1.5 text-subtle hover:text-bad cursor-pointer"
                      aria-label={t("Supprimer la collection", "Delete collection")}
                    >
                      <Trash2 size={14} />
                    </button>
                  </span>
                </div>
                {/* keep already referenced to silence unused warning */}
                <span className="hidden">{already.size}</span>
              </Card>
            );
          })}
        </div>
      )}

      {/* create modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)}>
        <div className="p-6">
          <h3 className="font-display text-lg font-semibold text-ink">{t("Nouvelle collection", "New collection")}</h3>
          <div className="mt-4 space-y-3">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("Nom de la collection — p. ex. « Kit d'onboarding client »", "Collection name — e.g. “Client onboarding kit”")}
              maxLength={80}
              className="input"
              autoFocus
            />
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t("À quoi sert-elle ? (facultatif)", "What is it for? (optional)")}
              maxLength={300}
              className="input"
            />
            <div className="flex gap-2">
              {[
                { key: true, label: t("Partagée avec l'équipe", "Shared with team"), icon: Users },
                { key: false, label: t("Privée", "Private to me"), icon: Lock },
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
              <Button variant="ghost" onClick={() => setCreateOpen(false)}>{t("Annuler", "Cancel")}</Button>
              <Button onClick={create} disabled={saving}>
                {saving ? <Loader2 size={14} className="animate-spin" /> : null} {t("Créer", "Create")}
              </Button>
            </div>
          </div>
        </div>
      </Modal>

      {/* add prompt modal */}
      <Modal open={addTo !== null} onClose={() => setAddTo(null)}>
        <div className="p-6">
          <h3 className="font-display text-lg font-semibold text-ink">
            {t(`Ajouter un prompt à « ${addTo?.name} »`, `Add a prompt to “${addTo?.name}”`)}
          </h3>
          <div className="relative mt-3">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-subtle" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("Chercher dans la bibliothèque…", "Search the library…")}
              className="input h-10 pl-9"
              autoFocus
            />
          </div>
          <div className="mt-3 max-h-64 space-y-1 overflow-y-auto">
            {searchLoading && <p className="py-4 text-center text-sm text-subtle"><Loader2 size={16} className="mx-auto animate-spin" /></p>}
            {!searchLoading && allPrompts.map((p) => {
              const inCol = (addTo?.prompts ?? []).some((x) => x.id === p.id);
              return (
                <button
                  key={p.id}
                  onClick={() => addTo && togglePrompt(addTo, p.id, inCol)}
                  className="flex w-full items-center justify-between rounded-lg border border-line px-3 py-2 text-left text-[13px] cursor-pointer transition-colors hover:border-brand/40"
                >
                  <span className="truncate text-ink">{p.title}</span>
                  <span className={cn("text-[11px] font-medium", inCol ? "text-brand" : "text-subtle")}>
                    {inCol ? t("dans la collection ✓", "in collection ✓") : t("ajouter +", "add +")}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </Modal>

      <span className="hidden">{sharedByOthers.length}</span>
      </>}
      <Modal open={!!confirmDelete} onClose={() => { if (!deleting) setConfirmDelete(null); }}><div className="space-y-4 p-6"><h3 className="font-display text-lg font-semibold text-ink">{t('Mettre cette collection à la corbeille ?', 'Move this collection to trash?')}</h3><p className="break-words text-sm text-ink">{confirmDelete?.name}</p><p className="text-sm text-subtle">{t('Ses associations seront conservées pour une restauration. Les prompts eux-mêmes ne seront pas supprimés.', 'Its associations will be preserved for restoration. The prompts themselves will not be deleted.')}</p><div className="flex justify-end gap-2"><Button variant="ghost" disabled={deleting} onClick={() => setConfirmDelete(null)}>{t('Annuler', 'Cancel')}</Button><Button disabled={deleting} onClick={() => { if (confirmDelete) void removeCollection(confirmDelete); }}>{deleting && <Loader2 size={14} className="animate-spin" />}{t('Mettre à la corbeille', 'Move to trash')}</Button></div></div></Modal>
    </div>
  );
}
