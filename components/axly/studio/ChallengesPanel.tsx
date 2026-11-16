"use client";

import { useState } from "react";
import { Archive, ArchiveRestore, CalendarRange, Loader2, Pencil, Plus, Trash2, Users } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { apiSend } from "@/lib/client";
import type { StudioChallenge } from "@/lib/badge-rules";
import { Button, Card, Modal, EmptyState } from "@/components/axly/ui";
import type { Option } from "@/components/axly/studio/RuleBuilder";
import { ErrorNote, Field, fmtDate, fromLocalInput, inputCls, selectCls, textareaCls, toLocalInput } from "@/components/axly/studio/shared";

function phase(c: StudioChallenge): "upcoming" | "ongoing" | "ended" | "archived" {
  if (c.status === "archived") return "archived";
  const now = Date.now();
  if (new Date(c.startsAt).getTime() > now) return "upcoming";
  if (new Date(c.endsAt).getTime() < now) return "ended";
  return "ongoing";
}

const PHASE_STYLE: Record<ReturnType<typeof phase>, string> = {
  ongoing: "bg-[#16A34A]/15 text-[#16A34A]",
  upcoming: "bg-[#2B7FB8]/15 text-[#2B7FB8]",
  ended: "bg-[#5C7080]/15 text-[#5C7080]",
  archived: "bg-[#012D48]/10 text-subtle",
};

export function ChallengesPanel({
  challenges,
  categories,
  loading,
  onChanged,
}: {
  challenges: StudioChallenge[];
  categories: Option[];
  loading: boolean;
  onChanged: () => void;
}) {
  const { t, lang } = useI18n();
  const [editing, setEditing] = useState<StudioChallenge | "new" | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const phaseLabel = (p: ReturnType<typeof phase>) =>
    p === "ongoing" ? t("En cours", "Ongoing") : p === "upcoming" ? t("À venir", "Upcoming") : p === "ended" ? t("Terminé", "Ended") : t("Archivé", "Archived");

  const act = async (c: StudioChallenge, kind: "archive" | "restore" | "delete") => {
    if (kind === "delete" && !window.confirm(t(`Supprimer le défi « ${c.title} » ?`, `Delete challenge "${c.title}"?`))) return;
    setBusyId(c.id);
    setError(null);
    try {
      if (kind === "delete") await apiSend(`/api/studio/challenges/${c.id}`, "DELETE");
      else await apiSend(`/api/studio/challenges/${c.id}`, "PATCH", { status: kind === "archive" ? "archived" : "active" });
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Échec.", "Failed."));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-xl text-[13px] text-subtle">
          {t(
            "Un défi est un thème limité dans le temps. Les auteurs y rattachent leurs prompts depuis l'éditeur ; les badges peuvent ensuite récompenser la participation.",
            "A challenge is a time-boxed theme. Authors attach prompts from the editor; badges can then reward participation.",
          )}
        </p>
        <Button size="sm" onClick={() => setEditing("new")}>
          <Plus size={14} /> {t("Nouveau défi", "New challenge")}
        </Button>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}

      {loading && challenges.length === 0 ? (
        <div className="flex justify-center py-12 text-subtle">
          <Loader2 className="animate-spin" size={18} />
        </div>
      ) : challenges.length === 0 ? (
        <EmptyState
          variant="spark"
          title={t("Aucun défi pour l'instant", "No challenge yet")}
          hint={t("Lancez un premier thème pour animer la communauté.", "Launch a first theme to energise the community.")}
          action={
            <Button size="sm" onClick={() => setEditing("new")}>
              <Plus size={14} /> {t("Créer un défi", "Create a challenge")}
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {challenges.map((c) => {
            const p = phase(c);
            return (
              <Card key={c.id} className="flex flex-col gap-2 p-4">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-[15px] font-semibold text-ink">{c.title}</p>
                    {c.description && <p className="mt-0.5 line-clamp-2 text-[12.5px] text-subtle">{c.description}</p>}
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${PHASE_STYLE[p]}`}>{phaseLabel(p)}</span>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-subtle">
                  <span className="inline-flex items-center gap-1">
                    <CalendarRange size={13} /> {fmtDate(c.startsAt, lang)} → {fmtDate(c.endsAt, lang)}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Users size={13} /> {c.participants} {t("participant(s)", "participant(s)")} · {c.prompts} prompt(s)
                  </span>
                  {c.categoryName && <span className="rounded-full bg-[var(--axly-elevated)] px-2 text-ink">{c.categoryName}</span>}
                </div>
                <div className="mt-auto flex flex-wrap gap-1 pt-1">
                  <Button variant="ghost" size="sm" onClick={() => setEditing(c)}>
                    <Pencil size={13} /> {t("Modifier", "Edit")}
                  </Button>
                  {c.status === "archived" ? (
                    <Button variant="ghost" size="sm" disabled={busyId === c.id} onClick={() => act(c, "restore")}>
                      <ArchiveRestore size={13} /> {t("Réactiver", "Restore")}
                    </Button>
                  ) : (
                    <Button variant="ghost" size="sm" disabled={busyId === c.id} onClick={() => act(c, "archive")}>
                      <Archive size={13} /> {t("Archiver", "Archive")}
                    </Button>
                  )}
                  {c.prompts === 0 && (
                    <Button variant="ghost" size="sm" disabled={busyId === c.id} onClick={() => act(c, "delete")} className="hover:text-[#DC2626]">
                      <Trash2 size={13} /> {t("Supprimer", "Delete")}
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <ChallengeModal
        value={editing}
        categories={categories}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          onChanged();
        }}
      />
    </div>
  );
}

function ChallengeModal({
  value,
  categories,
  onClose,
  onSaved,
}: {
  value: StudioChallenge | "new" | null;
  categories: Option[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const existing = value && value !== "new" ? value : null;
  const key = value === "new" ? "new" : existing?.id ?? "none";
  return value ? <ChallengeForm key={key} existing={existing} categories={categories} onClose={onClose} onSaved={onSaved} t={t} /> : null;
}

function ChallengeForm({
  existing,
  categories,
  onClose,
  onSaved,
  t,
}: {
  existing: StudioChallenge | null;
  categories: Option[];
  onClose: () => void;
  onSaved: () => void;
  t: (fr: string, en: string) => string;
}) {
  const now = new Date();
  const inTwoWeeks = new Date(now.getTime() + 14 * 86400000);
  const [title, setTitle] = useState(existing?.title ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [categoryId, setCategoryId] = useState(existing?.categoryId ?? "");
  const [startsAt, setStartsAt] = useState(toLocalInput(existing?.startsAt ?? now.toISOString()));
  const [endsAt, setEndsAt] = useState(toLocalInput(existing?.endsAt ?? inTwoWeeks.toISOString()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    const body = { title, description, categoryId: categoryId || null, startsAt: fromLocalInput(startsAt), endsAt: fromLocalInput(endsAt) };
    try {
      if (existing) await apiSend(`/api/studio/challenges/${existing.id}`, "PATCH", body);
      else await apiSend("/api/studio/challenges", "POST", body);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Échec.", "Failed."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose}>
      <div className="space-y-3 p-5">
        <h3 className="font-display text-lg font-semibold text-ink">{existing ? t("Modifier le défi", "Edit challenge") : t("Nouveau défi", "New challenge")}</h3>
        <Field label={t("Thème *", "Theme *")}>
          <input className={inputCls} maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("Ex. Semaine du prompt RH", "e.g. HR prompt week")} autoFocus />
        </Field>
        <Field label={t("Description", "Description")}>
          <textarea className={textareaCls} rows={3} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field label={t("Catégorie", "Category")} hint={t("Si elle est définie, seuls les prompts de cette catégorie peuvent participer.", "If set, only prompts in that category can join.")}>
          <select className={selectCls} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">{t("Toutes les catégories", "All categories")}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("Début *", "Start *")}>
            <input type="datetime-local" className={inputCls} value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
          </Field>
          <Field label={t("Fin *", "End *")}>
            <input type="datetime-local" className={inputCls} value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
          </Field>
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={onClose}>
            {t("Annuler", "Cancel")}
          </Button>
          <Button size="sm" onClick={submit} disabled={busy}>
            {busy && <Loader2 size={13} className="animate-spin" />} {existing ? t("Enregistrer", "Save") : t("Créer", "Create")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
