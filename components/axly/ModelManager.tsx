"use client";

import { useState } from "react";
import { Loader2, Pencil, Plus, Trash2, X, Check, Cpu, Inbox, ThumbsUp, ThumbsDown } from "lucide-react";
import { apiSend, useApi } from "@/lib/client";
import { useI18n } from "@/lib/i18n";
import { Button, Card, Avatar, timeAgo } from "@/components/axly/ui";
import type { AiModelItem } from "@/components/axly/ModelPicker";

export function ModelManager({
  signedIn,
  canManage = false,
  canCreate = false,
  onChanged,
}: {
  signedIn: boolean;
  canManage?: boolean;
  canCreate?: boolean;
  onChanged?: () => void;
}) {
  const { t } = useI18n();
  const api = useApi<{ models: AiModelItem[] }>("/api/ai-models?scope=manage");
  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const all = api.data?.models ?? [];
  const models = all.filter((m) => m.status !== "pending");
  const proposals = all.filter((m) => m.status === "pending");

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : t("Une erreur est survenue.", "Something went wrong."));

  async function review(id: string, action: "approve" | "reject") {
    setBusyId(id);
    setError(null);
    try {
      await apiSend(`/api/ai-models/${id}/review`, "POST", { action, reason: action === "reject" ? rejectReason : undefined });
      setRejectingId(null);
      setRejectReason("");
      await api.reload();
      onChanged?.();
    } catch (e) {
      fail(e);
    } finally {
      setBusyId(null);
    }
  }

  async function addModel() {
    if (!newName.trim()) return;
    setAdding(true);
    setError(null);
    try {
      await apiSend("/api/ai-models", "POST", { name: newName.trim() });
      setNewName("");
      await api.reload();
    } catch (e) {
      fail(e);
    } finally {
      setAdding(false);
    }
  }

  async function renameModel(id: string) {
    if (!editName.trim()) return;
    setBusyId(id);
    setError(null);
    try {
      await apiSend(`/api/ai-models/${id}`, "PATCH", { name: editName.trim() });
      setEditingId(null);
      await api.reload();
    } catch (e) {
      fail(e);
    } finally {
      setBusyId(null);
    }
  }

  async function deleteModel(id: string) {
    setBusyId(id);
    setError(null);
    try {
      await apiSend(`/api/ai-models/${id}`, "DELETE");
      await api.reload();
    } catch (e) {
      fail(e);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card className="p-5">
      <h2 className="mb-1 flex items-center gap-2 font-display text-base font-semibold text-ink">
        <Cpu size={16} className="text-brand" /> {t("Modèles recommandés", "Recommended models")}
      </h2>
      <p className="mb-4 text-xs text-subtle">
        {canManage
          ? t(
              "Validez les modèles proposés par les membres, ajoutez, renommez ou supprimez des modèles.",
              "Review models suggested by members, add, rename or delete models.",
            )
          : t(
              "Un modèle proposé par un membre reste privé tant qu'il n'est pas validé : validez-le ou refusez-le, ou ajoutez directement un modèle public.",
              "A model suggested by a member stays private until approved — approve or reject it, or add a public model right away.",
            )}
      </p>

      {!signedIn ? (
        <p className="text-sm text-subtle">{t("Connectez-vous pour gérer les modèles.", "Sign in to manage models.")}</p>
      ) : (
        <>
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
                {proposals.map((m) => (
                  <li key={m.id} className="rounded-lg border border-line bg-panel p-3">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-semibold text-ink">{m.name}</p>
                        <p className="mt-1 flex items-center gap-1.5 text-[11.5px] text-subtle">
                          <Avatar name={m.proposedByName ?? "?"} size={16} />
                          {m.proposedByName ?? t("Un membre", "A member")}
                          {m.createdAt ? <> · {timeAgo(m.createdAt)}</> : null}
                          {(m.promptCount ?? 0) > 0 ? <> · {m.promptCount} {t("prompt(s) en attente", "prompt(s) waiting")}</> : null}
                        </p>
                      </div>
                      {rejectingId !== m.id && (
                        <div className="flex shrink-0 gap-1.5">
                          <Button size="sm" variant="outline" onClick={() => { setRejectingId(m.id); setRejectReason(""); }} disabled={busyId === m.id}>
                            <ThumbsDown size={13} /> {t("Refuser", "Reject")}
                          </Button>
                          <Button size="sm" onClick={() => review(m.id, "approve")} disabled={busyId === m.id}>
                            {busyId === m.id ? <Loader2 size={13} className="animate-spin" /> : <ThumbsUp size={13} />}
                            {t("Valider", "Approve")}
                          </Button>
                        </div>
                      )}
                    </div>
                    {rejectingId === m.id && (
                      <div className="mt-2.5 space-y-2">
                        <input
                          value={rejectReason}
                          autoFocus
                          onChange={(e) => setRejectReason(e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && review(m.id, "reject")}
                          placeholder={t("Motif (facultatif) — ex. doublon de « GPT-5 »", "Reason (optional) — e.g. duplicate of \"GPT-5\"")}
                          maxLength={200}
                          className="input h-9"
                        />
                        <p className="text-[11.5px] text-subtle">
                          {t("Les prompts concernés passeront sur « Tous modèles ».", "Related prompts will move to \"Any model\".")}
                        </p>
                        <div className="flex justify-end gap-1.5">
                          <Button size="sm" variant="ghost" onClick={() => setRejectingId(null)}>{t("Annuler", "Cancel")}</Button>
                          <Button size="sm" variant="danger" onClick={() => review(m.id, "reject")} disabled={busyId === m.id}>
                            {busyId === m.id ? <Loader2 size={13} className="animate-spin" /> : <ThumbsDown size={13} />}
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

          {canCreate && (
            <div className="flex gap-2">
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addModel()}
                placeholder={t("Nouveau modèle…", "New model…")}
                className="input h-9 flex-1"
                maxLength={60}
              />
              <Button onClick={addModel} disabled={adding || !newName.trim()} className="h-9 shrink-0">
                {adding ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
              </Button>
            </div>
          )}

          {error && <p className="mt-2 text-[13px] text-bad">{error}</p>}

          <div className="mt-4 space-y-1.5">
            {api.loading && models.length === 0 ? (
              <div className="flex justify-center py-4"><Loader2 size={18} className="animate-spin text-subtle" /></div>
            ) : models.length === 0 ? (
              <p className="text-sm text-subtle">{t("Aucun modèle pour l'instant.", "No models yet.")}</p>
            ) : (
              models.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2">
                  {editingId === m.id ? (
                    <>
                      <input
                        value={editName}
                        autoFocus
                        onChange={(e) => setEditName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") renameModel(m.id);
                          if (e.key === "Escape") setEditingId(null);
                        }}
                        className="input h-8 min-w-0 flex-1"
                        maxLength={60}
                      />
                      <button
                        type="button"
                        onClick={() => renameModel(m.id)}
                        disabled={busyId === m.id || !editName.trim()}
                        className="cursor-pointer text-ok hover:opacity-80"
                        title={t("Enregistrer", "Save")}
                      >
                        {busyId === m.id ? <Loader2 size={14} className="animate-spin" /> : <Check size={15} />}
                      </button>
                      <button type="button" onClick={() => setEditingId(null)} className="cursor-pointer text-subtle hover:text-ink" title={t("Annuler", "Cancel")}>
                        <X size={15} />
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="min-w-0 flex-1 truncate text-[14px] text-ink">{m.name}</span>
                      <span className="shrink-0 text-[11px] tabular-nums text-subtle">
                        {m.promptCount ?? 0} {t("prompts", "prompts")}
                      </span>
                      {canManage && (
                        <>
                          <button
                            type="button"
                            onClick={() => { setEditingId(m.id); setEditName(m.name); }}
                            className="cursor-pointer text-subtle hover:text-brand"
                            title={t("Renommer", "Rename")}
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteModel(m.id)}
                            disabled={busyId === m.id || (m.promptCount ?? 0) > 0}
                            className="cursor-pointer text-subtle hover:text-bad disabled:cursor-not-allowed disabled:opacity-40"
                            title={
                              (m.promptCount ?? 0) > 0
                                ? t("Des prompts recommandent ce modèle", "Prompts recommend this model")
                                : t("Supprimer", "Delete")
                            }
                          >
                            {busyId === m.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                          </button>
                        </>
                      )}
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
