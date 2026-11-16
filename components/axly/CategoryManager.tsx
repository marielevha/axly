"use client";

import { useState } from "react";
import { Loader2, Pencil, Plus, Trash2, X, Check, Shapes, Inbox, ThumbsUp, ThumbsDown } from "lucide-react";
import { apiSend, useApi } from "@/lib/client";
import { useI18n } from "@/lib/i18n";
import { Button, Card, Avatar, timeAgo } from "@/components/axly/ui";

interface ManagedCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
  icon: string;
  promptCount: number;
  status: "approved" | "pending";
  proposedByName?: string | null;
  createdAt?: string;
}

export function CategoryManager({ signedIn, canManage = false, canCreate = false, onChanged }: { signedIn: boolean; canManage?: boolean; canCreate?: boolean; onChanged?: () => void }) {
  const { t } = useI18n();
  const api = useApi<{ categories: ManagedCategory[] }>("/api/categories?scope=manage");
  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  const all = api.data?.categories ?? [];
  const cats = all.filter((c) => c.status !== "pending");
  const proposals = all.filter((c) => c.status === "pending");
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  async function review(id: string, action: "approve" | "reject") {
    setBusyId(id);
    setError(null);
    try {
      await apiSend(`/api/categories/${id}/review`, "POST", { action, reason: action === "reject" ? rejectReason : undefined });
      setRejectingId(null);
      setRejectReason("");
      await api.reload();
      onChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Une erreur est survenue.", "Something went wrong."));
    } finally {
      setBusyId(null);
    }
  }

  async function addCategory() {
    if (!newName.trim()) return;
    setAdding(true);
    setError(null);
    try {
      await apiSend("/api/categories", "POST", { name: newName.trim() });
      setNewName("");
      await api.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Une erreur est survenue.", "Something went wrong."));
    } finally {
      setAdding(false);
    }
  }

  async function renameCategory(id: string) {
    if (!editName.trim()) return;
    setBusyId(id);
    setError(null);
    try {
      await apiSend(`/api/categories/${id}`, "PATCH", { name: editName.trim() });
      setEditingId(null);
      await api.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Une erreur est survenue.", "Something went wrong."));
    } finally {
      setBusyId(null);
    }
  }

  async function deleteCategory(id: string) {
    setBusyId(id);
    setError(null);
    try {
      await apiSend(`/api/categories/${id}`, "DELETE");
      await api.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Une erreur est survenue.", "Something went wrong."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card className="p-5">
      <h2 className="mb-1 flex items-center gap-2 font-display text-base font-semibold text-ink">
        <Shapes size={16} className="text-brand" /> {t("Catégories", "Categories")}
      </h2>
      <p className="mb-4 text-xs text-subtle">
        {t(
          canManage
            ? "Organisez le hub : validez les propositions des membres, ajoutez, renommez ou supprimez les catégories."
            : "Validez les propositions des membres (elles restent privées tant qu'elles ne sont pas validées) ou ajoutez directement une catégorie publique.",
          canManage
            ? "Organize the hub: review members' suggestions, add, rename or delete categories."
            : "Review members' suggestions (they stay private until approved) or add a public category right away.",
        )}
      </p>

      {!signedIn ? (
        <p className="text-sm text-subtle">{t("Connectez-vous pour gérer les catégories.", "Sign in to manage categories.")}</p>
      ) : (
        <>
          {/* Propositions des membres */}
          {proposals.length > 0 && (
            <div className="mb-5 rounded-xl border border-brand/30 bg-brand/[0.05] p-3">
              <h3 className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                <Inbox size={14} className="text-brand" />
                {t("Propositions à valider", "Suggestions to review")}
                <span className="rounded-full bg-brand px-1.5 py-0.5 text-[11px] font-bold leading-none text-white tabular-nums">
                  {proposals.length}
                </span>
              </h3>
              <ul className="space-y-2">
                {proposals.map((c) => (
                  <li key={c.id} className="rounded-lg border border-line bg-panel p-3">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-semibold text-ink">{c.name}</p>
                        {c.description && <p className="mt-0.5 text-[12.5px] text-subtle">{c.description}</p>}
                        <p className="mt-1 flex items-center gap-1.5 text-[11.5px] text-subtle">
                          <Avatar name={c.proposedByName ?? "?"} size={16} />
                          {c.proposedByName ?? t("Un membre", "A member")}
                          {c.createdAt ? <> · {timeAgo(c.createdAt)}</> : null}
                          {c.promptCount > 0 ? <> · {c.promptCount} {t("prompt(s) en attente", "prompt(s) waiting")}</> : null}
                        </p>
                      </div>
                      {rejectingId !== c.id && (
                        <div className="flex shrink-0 gap-1.5">
                          <Button size="sm" variant="outline" onClick={() => { setRejectingId(c.id); setRejectReason(""); }} disabled={busyId === c.id}>
                            <ThumbsDown size={13} /> {t("Refuser", "Reject")}
                          </Button>
                          <Button size="sm" onClick={() => review(c.id, "approve")} disabled={busyId === c.id}>
                            {busyId === c.id ? <Loader2 size={13} className="animate-spin" /> : <ThumbsUp size={13} />}
                            {t("Valider", "Approve")}
                          </Button>
                        </div>
                      )}
                    </div>
                    {rejectingId === c.id && (
                      <div className="mt-2.5 space-y-2">
                        <input
                          value={rejectReason}
                          autoFocus
                          onChange={(e) => setRejectReason(e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && review(c.id, "reject")}
                          placeholder={t("Motif (facultatif) — ex. doublon de « Marketing »", "Reason (optional) — e.g. duplicate of \"Marketing\"")}
                          maxLength={200}
                          className="input h-9"
                        />
                        <p className="text-[11.5px] text-subtle">
                          {t("Les prompts rangés dans cette catégorie passeront dans « Sans catégorie ».", "Prompts filed under it will move to \"Uncategorized\".")}
                        </p>
                        <div className="flex justify-end gap-1.5">
                          <Button size="sm" variant="ghost" onClick={() => setRejectingId(null)}>{t("Annuler", "Cancel")}</Button>
                          <Button size="sm" variant="danger" onClick={() => review(c.id, "reject")} disabled={busyId === c.id}>
                            {busyId === c.id ? <Loader2 size={13} className="animate-spin" /> : <ThumbsDown size={13} />}
                            {t("Confirmer le refus", "Confirm rejection")}
                          </Button>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Ajout */}
          {canCreate && (
          <div className="flex gap-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addCategory()}
              placeholder={t("Nouvelle catégorie…", "New category…")}
              className="input h-9 flex-1"
              maxLength={60}
            />
            <Button onClick={addCategory} disabled={adding || !newName.trim()} className="h-9 shrink-0">
              {adding ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
            </Button>
          </div>
          )}

          {error && <p className="mt-2 text-[13px] text-bad">{error}</p>}

          {/* Liste */}
          <div className="mt-4 space-y-1.5">
            {api.loading && cats.length === 0 ? (
              <div className="flex justify-center py-4"><Loader2 size={18} className="animate-spin text-subtle" /></div>
            ) : cats.length === 0 ? (
              <p className="text-sm text-subtle">{t("Aucune catégorie pour l'instant.", "No categories yet.")}</p>
            ) : (
              cats.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2">
                  {editingId === c.id ? (
                    <>
                      <input
                        value={editName}
                        autoFocus
                        onChange={(e) => setEditName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") renameCategory(c.id);
                          if (e.key === "Escape") setEditingId(null);
                        }}
                        className="input h-8 min-w-0 flex-1"
                        maxLength={60}
                      />
                      <button
                        type="button"
                        onClick={() => renameCategory(c.id)}
                        disabled={busyId === c.id || !editName.trim()}
                        className="cursor-pointer text-ok hover:opacity-80"
                        title={t("Enregistrer", "Save")}
                      >
                        {busyId === c.id ? <Loader2 size={14} className="animate-spin" /> : <Check size={15} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="cursor-pointer text-subtle hover:text-ink"
                        title={t("Annuler", "Cancel")}
                      >
                        <X size={15} />
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="min-w-0 flex-1 truncate text-[14px] text-ink">{c.name}</span>
                      <span className="shrink-0 text-[11px] tabular-nums text-subtle">
                        {c.promptCount} {t("prompts", "prompts")}
                      </span>
                      {canManage && (<>
                      <button
                        type="button"
                        onClick={() => { setEditingId(c.id); setEditName(c.name); }}
                        className="cursor-pointer text-subtle hover:text-brand"
                        title={t("Renommer", "Rename")}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteCategory(c.id)}
                        disabled={busyId === c.id || c.promptCount > 0}
                        className="cursor-pointer text-subtle hover:text-bad disabled:cursor-not-allowed disabled:opacity-40"
                        title={
                          c.promptCount > 0
                            ? t("Des prompts utilisent cette catégorie", "Prompts use this category")
                            : t("Supprimer", "Delete")
                        }
                      >
                        {busyId === c.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                      </button>
                      </>)}
                    </>
                  )}
                </div>
              ))
            )}
          </div>
        </>
      )}
    </Card>
  );
}
