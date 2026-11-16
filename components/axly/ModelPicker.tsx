"use client";

import { useMemo, useState } from "react";
import { Hourglass, Loader2, Plus, Send } from "lucide-react";
import { apiSend, useApi } from "@/lib/client";
import { useI18n, tModel } from "@/lib/i18n";
import { Button } from "@/components/axly/ui";

export interface AiModelItem {
  id: string;
  name: string;
  slug: string;
  status: "approved" | "pending";
  promptCount?: number;
  proposedByName?: string | null;
  createdAt?: string;
}

const ANY_MODEL = "Any model";

/**
 * "Recommended model" select + "suggest a model" inline form.
 * Lists validated models plus the member's own pending proposals.
 */
export function ModelPicker({ value, onChange }: { value: string; onChange: (name: string) => void }) {
  const { t } = useI18n();
  const api = useApi<{ models: AiModelItem[] }>("/api/ai-models");
  const [added, setAdded] = useState<AiModelItem[]>([]);
  const [proposing, setProposing] = useState(false);
  const [name, setName] = useState("");
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [justSent, setJustSent] = useState<string | null>(null);

  const list = useMemo(() => {
    const base = api.data?.models ?? [];
    const names = new Set(base.map((m) => m.name));
    return [...base, ...added.filter((m) => !names.has(m.name))];
  }, [api.data, added]);

  const approved = list.filter((m) => m.status !== "pending");
  const pending = list.filter((m) => m.status === "pending");
  const selected = list.find((m) => m.name === value);
  // the current value may not be in the list yet while it loads
  const showCurrent = value !== ANY_MODEL && !selected;

  async function propose() {
    if (name.trim().length < 2) {
      setErr(t("Donnez un nom au modèle (2 caractères minimum).", "Give the model a name (2 characters minimum)."));
      return;
    }
    setSending(true);
    setErr(null);
    try {
      const res = await apiSend<{ model: AiModelItem }>("/api/ai-models", "POST", { name: name.trim() });
      setAdded((a) => [...a, res.model]);
      onChange(res.model.name);
      setJustSent(res.model.status === "pending" ? res.model.name : null);
      setName("");
      setProposing(false);
      api.reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : t("Impossible d'envoyer la proposition.", "Could not send the proposal."));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor="axly-model" className="text-[12px] font-medium uppercase tracking-wide text-subtle">
          {t("Modèle recommandé", "Recommended model")}
        </label>
        {!proposing && (
          <button
            type="button"
            onClick={() => { setProposing(true); setErr(null); setJustSent(null); }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full text-[12px] font-semibold text-brand hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          >
            <Plus size={12} /> {t("Proposer", "Suggest")}
          </button>
        )}
      </div>

      <select id="axly-model" value={value} onChange={(e) => onChange(e.target.value)} className="input cursor-pointer">
        <option value={ANY_MODEL}>{tModel(ANY_MODEL)}</option>
        {showCurrent && <option value={value}>{value}</option>}
        {approved.map((m) => (
          <option key={m.id} value={m.name}>{m.name}</option>
        ))}
        {pending.length > 0 && (
          <optgroup label={t("Mes propositions (en attente)", "My suggestions (pending)")}>
            {pending.map((m) => (
              <option key={m.id} value={m.name}>
                {m.name} — {t("en attente", "pending")}
              </option>
            ))}
          </optgroup>
        )}
      </select>

      {selected?.status === "pending" && !proposing && (
        <p className="flex items-start gap-1.5 rounded-xl border border-line bg-[var(--axly-elevated)] px-3 py-2 text-[12px] leading-relaxed text-subtle">
          <Hourglass size={13} className="mt-0.5 shrink-0 text-brand" />
          <span>
            {justSent === selected.name ? (
              <strong className="font-semibold text-ink">{t("Proposition envoyée ! ", "Suggestion sent! ")}</strong>
            ) : null}
            {t(
              "Ce modèle attend la validation d'un modérateur ou d'un administrateur. En attendant, les autres voient « Tous modèles » sur votre prompt.",
              "This model is awaiting a moderator or administrator. Meanwhile others see \"Any model\" on your prompt.",
            )}
          </span>
        </p>
      )}

      {proposing && (
        <div className="space-y-2.5 rounded-xl border border-brand/30 bg-brand/[0.05] p-3">
          <p className="text-[12.5px] leading-relaxed text-subtle">
            {t(
              "Votre modèle n'est pas dans la liste ? Proposez-le : il devient visible pour tout le monde une fois validé.",
              "Your model isn't listed? Suggest it — everyone will see it once approved.",
            )}
          </p>
          <input
            value={name}
            autoFocus
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); propose(); }
              if (e.key === "Escape") setProposing(false);
            }}
            maxLength={60}
            placeholder={t("Nom du modèle, ex. Grok 4", "Model name, e.g. Grok 4")}
            className="input"
            aria-label={t("Nom du modèle proposé", "Suggested model name")}
          />
          {err && <p className="text-[12.5px] text-bad" role="alert">{err}</p>}
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => { setProposing(false); setErr(null); }}>
              {t("Annuler", "Cancel")}
            </Button>
            <Button size="sm" onClick={propose} disabled={sending || name.trim().length < 2}>
              {sending ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
              {t("Proposer", "Suggest")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
