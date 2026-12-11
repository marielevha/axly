"use client";
import { currentWorkspaceSlug } from '@/lib/workspace-client';
import type { WorkspaceOverview } from '@/lib/workspace-types';

import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Save,
  Rocket,
  X,
  Loader2,
  Eye,
  Layers,
  Type,
  Hash,
  SlidersHorizontal,
  FileText,
  Braces,
  CheckCircle2,
  Plus,
  Send,
  Hourglass,
} from "lucide-react";
import { Button, Modal } from "@/components/axly/ui";
import { AxlyMascot } from "@/components/axly/AxlyMascot";
import { DIFFICULTIES, type Category, type Prompt, type VariableType } from "@/lib/types";
import { ModelPicker } from "@/components/axly/ModelPicker";
import { apiSend, useApi } from "@/lib/client";
import { useI18n, tDifficulty } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { VARIABLE_TYPE_META, variableTypeMeta } from "@/components/axly/variableTypes";

export interface EditorResult {
  id: string;
  firstPrompt?: boolean;
}

const VAR_RE = /\{([a-zA-Z0-9_ -]+)\}/g;

/** Names that very likely expect a number — used only as the initial guess. */
const NUMBER_HINT =
  /(^|[_ -])(nb|nombre|number|num|count|nbr|age|budget|montant|amount|prix|price|quantite|quantity|qty|taille|size|max|min|mots|words|jours|days|heures|hours|minutes|duree|duration|pourcentage|percent|annee|year|limite|limit|niveau|level)([_ -]|s?$)/i;

/** Names that very likely expect a date. */
const DATE_HINT = /(^|[_ -])(date|deadline|echeance|naissance|birthday|livraison|delivery)([_ -]|s?$)/i;

/** Names that very likely expect a long text pasted by the user. */
const LONGTEXT_HINT =
  /(^|[_ -])(texte|text|contenu|content|article|transcript|transcription|notes|document|extrait|excerpt|brief|compte_rendu)([_ -]|s?$)/i;

function guessType(name: string): VariableType {
  const plain = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (DATE_HINT.test(plain)) return "date";
  if (NUMBER_HINT.test(plain)) return "number";
  if (LONGTEXT_HINT.test(plain)) return "longtext";
  return "text";
}

/**
 * Full-page prompt editor ("Balance ton prompt").
 * Left: content + typed variables. Right (sticky): settings + live preview.
 * Existing prompts autosave every 2s of inactivity.
 */
interface OpenChallenge {
  id: string;
  title: string;
  description: string;
  categoryId: string | null;
  categoryName: string | null;
  startsAt: string;
  endsAt: string;
  participants: number;
}

export function PromptEditor({
  categories,
  onCancel,
  onSaved,
  editing,
}: {
  categories: Category[];
  onCancel: () => void;
  onSaved: (result: EditorResult) => void;
  editing?: Prompt | null;
}) {
  const { t, lang } = useI18n();
  const [title, setTitle] = useState(editing?.title ?? "");
  const [description, setDescription] = useState(editing?.description ?? "");
  const [categoryId, setCategoryId] = useState(editing?.categoryId || categories[0]?.id || "");
  const [tags, setTags] = useState<string[]>(editing?.tags ?? []);
  const [tagInput, setTagInput] = useState("");
  const [aiModel, setAiModel] = useState(editing?.aiModel ?? "Any model");
  const [difficulty, setDifficulty] = useState(editing?.difficulty ?? "Intermediate");
  const [visibility, setVisibility] = useState<"team" | "private">(editing?.visibility ?? "team");
  const [workspaceSlug, setWorkspaceSlug] = useState<string | null>(null);
  const [accessTeamId, setAccessTeamId] = useState(editing?.accessTeamId ?? '');
  useEffect(() => setWorkspaceSlug(currentWorkspaceSlug()), []);
  const workspaceApi = useApi<WorkspaceOverview>(workspaceSlug ? `/api/workspaces/${workspaceSlug}` : null);
  const memberApi = useApi<{ email: string }>('/api/me');
  const memberId = workspaceApi.data?.members.find(member => member.email === memberApi.data?.email)?.user_id;
  const allowedTeams = workspaceApi.data?.teams.filter(team => memberId && team.member_ids.includes(memberId)) ?? [];
  const [body, setBody] = useState(editing?.body ?? "");
  const [challengeId, setChallengeId] = useState(editing?.challengeId ?? "");
  const challengesApi = useApi<{ challenges: OpenChallenge[] }>("/api/challenges");
  const challengeOptions = useMemo(() => {
    const list = challengesApi.data?.challenges ?? [];
    if (editing?.challengeId && !list.some((c) => c.id === editing.challengeId))
      return [...list, { id: editing.challengeId, title: editing.challengeTitle ?? "—", description: "", categoryId: null, categoryName: null, startsAt: "", endsAt: "", participants: 0 }];
    return list;
  }, [challengesApi.data, editing]);
  const selectedChallenge = challengeOptions.find((c) => c.id === challengeId) ?? null;
  const challengeMismatch = !!selectedChallenge?.categoryId && selectedChallenge.categoryId !== categoryId;
  const [typeOverrides, setTypeOverrides] = useState<Record<string, VariableType>>(editing?.variableTypes ?? {});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [autosaving, setAutosaving] = useState(false);

  // categories may arrive after mount
  useEffect(() => {
    if (!categoryId && categories[0]) setCategoryId(categories[0].id);
  }, [categories, categoryId]);

  const variables = useMemo(() => {
    const set = new Set<string>();
    for (const m of body.matchAll(VAR_RE)) set.add(m[1].trim());
    return Array.from(set);
  }, [body]);

  const variableTypes = useMemo(() => {
    const out: Record<string, VariableType> = {};
    for (const v of variables) out[v] = typeOverrides[v] ?? guessType(v);
    return out;
  }, [variables, typeOverrides]);

  // Valeurs proposées des variables « Liste de choix » (gardées même si on change de type, au cas où on y revient)
  const [optionsMap, setOptionsMap] = useState<Record<string, string[]>>(editing?.variableOptions ?? {});
  const variableOptions = useMemo(() => {
    const out: Record<string, string[]> = {};
    for (const v of variables) if (variableTypes[v] === "choice") out[v] = optionsMap[v] ?? [];
    return out;
  }, [variables, variableTypes, optionsMap]);

  const snapshot = JSON.stringify({ title, description, body, categoryId, challengeId, tags, aiModel, difficulty, visibility, variableTypes, variableOptions, accessTeamId });
  const [lastSaved, setLastSaved] = useState(snapshot);
  const dirty = snapshot !== lastSaved;

  // autosave — only for existing prompts (new ones wait for an explicit save)
  useEffect(() => {
    if (!editing || !dirty) return;
    const timer = setTimeout(async () => {
      if (!title.trim() || !body.trim()) return;
      setAutosaving(true);
      try {
        await apiSend(`/api/prompts/${editing.id}`, "PATCH", {
          title: title.trim(),
          description,
          body,
          categoryId,
          ...(challengeMismatch ? {} : { challengeId: challengeId || null }),
          tags,
          aiModel,
          difficulty,
          visibility,
          ...(workspaceSlug ? { accessTeamId: accessTeamId || null } : {}),
          variableTypes,
          variableOptions,
        }, { feedback:false });
        setLastSaved(snapshot);
        setSavedAt(new Date());
      } catch {
        /* silent — the explicit save surfaces errors */
      } finally {
        setAutosaving(false);
      }
    }, 2000);
    return () => clearTimeout(timer);
  }, [editing, dirty, snapshot, title, description, body, categoryId, challengeId, challengeMismatch, tags, aiModel, difficulty, visibility, variableTypes, variableOptions]);

  function leave() {
    if (!editing && (title.trim() || body.trim())) {
      const ok = window.confirm(t("Quitter sans enregistrer ? Votre prompt sera perdu.", "Leave without saving? Your prompt will be lost."));
      if (!ok) return;
    }
    onCancel();
  }

  function addTag() {
    const tg = tagInput.trim().replace(/^#/, "");
    if (tg && !tags.includes(tg) && tags.length < 8) setTags([...tags, tg]);
    setTagInput("");
  }

  async function save(status: "draft" | "published") {
    if (!title.trim() || !body.trim()) {
      setError(t("Le titre et le contenu du prompt sont tous deux obligatoires.", "Title and prompt content are both required."));
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    const payload = {
      title: title.trim(),
      description: description.trim(),
      body,
      categoryId,
      challengeId: challengeId || null,
      tags,
      aiModel,
      difficulty,
      visibility,
      ...(workspaceSlug ? { accessTeamId: accessTeamId || null } : {}),
      variableTypes,
      variableOptions,
      status,
    };
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        await apiSend(`/api/prompts/${editing.id}`, "PATCH", payload);
        setLastSaved(snapshot);
        onSaved({ id: editing.id });
      } else {
        const res = await apiSend<{ id: string; firstPrompt: boolean }>("/api/prompts", "POST", payload);
        setLastSaved(snapshot);
        onSaved({ id: res.id, firstPrompt: res.firstPrompt });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Impossible d'enregistrer le prompt.", "Could not save the prompt."));
    } finally {
      setSaving(false);
    }
  }

  function insertVariable() {
    const base = t("ma_variable", "my_variable");
    setBody((b) => {
      // Premier nom libre : ma_variable, ma_variable1, ma_variable2… (recalculé à chaque ajout,
      // donc si on supprime une variable, son numéro est de nouveau disponible).
      const used = new Set<string>();
      const re = /\{([a-zA-Z0-9_ -]+)\}/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(b)) !== null) used.add(m[1].trim());
      let name = base;
      for (let i = 1; used.has(name); i++) name = `${base}${i}`;
      return `${b}${b && !b.endsWith(" ") && !b.endsWith("\n") ? " " : ""}{${name}}`;
    });
  }

  const publishLabel =
    editing?.status === "published" ? t("Mettre à jour", "Update") : t("Publier", "Publish");

  const actions = (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" onClick={() => save("draft")} disabled={saving}>
        <Save size={15} /> {t("Brouillon", "Draft")}
      </Button>
      <Button onClick={() => save("published")} disabled={saving}>
        {saving ? <Loader2 size={15} className="animate-spin" /> : <Rocket size={15} />}
        {publishLabel}
      </Button>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-line bg-panel px-4 py-3 text-xs text-subtle"><strong className="text-ink">{workspaceSlug ? `${workspaceApi.data?.workspace.name ?? 'Espace professionnel'} · publication privée` : 'Axly Community · compte personnel'}</strong><p className="mt-1">{workspaceSlug ? 'Ce prompt reste dans votre espace de travail. Il ne sera jamais publié automatiquement dans Community.' : 'Choisissez explicitement une publication publique ou un prompt personnel privé.'}</p></div>
      {/* ---------- page header ---------- */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-start gap-3">
          <button
            onClick={leave}
            className="mt-1 inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-line bg-panel text-subtle transition-colors hover:border-brand/40 hover:text-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            aria-label={t("Retour", "Back")}
          >
            <ArrowLeft size={17} />
          </button>
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-wide text-brand">
              {editing ? t("Le Labo · édition", "The Lab · editing") : t("Le Labo · nouvelle pépite", "The Lab · new gem")}
            </p>
            <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {editing ? t("Peaufine ton prompt", "Polish your prompt") : t("Balance ton meilleur prompt !", "Drop your best prompt!")}
            </h1>
            <div className="mt-1 h-4 text-[12px]">
              {autosaving ? (
                <span className="inline-flex items-center gap-1 text-subtle">
                  <Loader2 size={11} className="animate-spin" /> {t("enregistrement auto…", "autosaving…")}
                </span>
              ) : savedAt && !dirty ? (
                <span className="inline-flex items-center gap-1 text-ok">
                  <CheckCircle2 size={12} /> {t("brouillon enregistré", "draft saved")}
                </span>
              ) : editing ? (
                <span className="text-subtle">{t("Enregistrement automatique activé", "Autosave is on")}</span>
              ) : (
                <span className="text-subtle">{t("Rien n'est publié tant que vous ne cliquez pas sur Publier", "Nothing goes live until you hit Publish")}</span>
              )}
            </div>
          </div>
        </div>
        <div className="hidden sm:block">{actions}</div>
      </div>

      {error && (
        <p className="rounded-xl border border-bad/30 bg-bad/10 px-4 py-2.5 text-[13px] text-bad" role="alert">
          {error}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* ---------- LEFT: content ---------- */}
        <div className="min-w-0 space-y-6">
          <Section icon={FileText} title={t("L'essentiel", "The basics")}>
            <Field label={t("Titre", "Title")} required>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t("ex. Le réviseur de code socratique", "e.g. The Socratic Code Reviewer")}
                maxLength={120}
                className="input"
              />
            </Field>
            <Field label={t("Description", "Description")} hint={`${description.length}/180`}>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t("Que fait ce prompt, en une ligne ?", "What does this prompt do, in one line?")}
                maxLength={180}
                className="input"
              />
            </Field>
          </Section>

          <Section
            icon={Braces}
            title={t("Le prompt", "The prompt")}
            aside={
              <button
                type="button"
                onClick={insertVariable}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-brand/30 bg-brand/[0.07] px-3 py-1 text-[12px] font-semibold text-brand transition-colors hover:bg-brand/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
              >
                <Braces size={12} /> {t("Insérer une variable", "Insert a variable")}
              </button>
            }
          >
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={t(
                "Écrivez le prompt complet. Mettez les parties à personnaliser entre accolades, ex. {sujet} ou {nombre_de_mots} — elles deviennent des champs à remplir.",
                "Write the full prompt. Put the parts to customise between braces, e.g. {topic} or {word_count} — they become fields to fill in.",
              )}
              rows={14}
              className="input min-h-[280px] resize-y font-mono text-[13px] leading-relaxed"
              aria-label={t("Contenu du prompt", "Prompt content")}
            />
          </Section>

          <Section
            icon={Layers}
            title={t("Variables", "Variables")}
            aside={
              <span className="rounded-full bg-[var(--axly-elevated)] px-2.5 py-0.5 text-[12px] font-semibold text-subtle tabular-nums">
                {variables.length}
              </span>
            }
          >
            {variables.length === 0 ? (
              <div className="flex items-center gap-4 rounded-xl border border-dashed border-line bg-page p-4">
                <AxlyMascot variant="curious" size={56} />
                <p className="text-[13px] leading-relaxed text-subtle">
                  {lang === "fr" ? (
                    <>Aucune variable pour l&apos;instant. Écrivez <code className="rounded bg-[var(--axly-elevated)] px-1 font-mono text-ink">{"{comme_ceci}"}</code> dans le prompt pour le rendre réutilisable, puis choisissez ici son type : texte, texte long, nombre, date ou liste de choix.</>
                  ) : (
                    <>No variables yet. Write <code className="rounded bg-[var(--axly-elevated)] px-1 font-mono text-ink">{"{like_this}"}</code> in the prompt to make it reusable, then choose its type here: text, long text, number, date or choice list.</>
                  )}
                </p>
              </div>
            ) : (
              <>
                <p className="text-[13px] text-subtle">
                  {t(
                    "Choisissez le type de chaque variable : le champ proposé à ceux qui utilisent le prompt s'adapte (zone de saisie étendue, clavier numérique, calendrier ou menu déroulant).",
                    "Pick each variable's type: the field shown to people using the prompt adapts (larger text area, numeric keypad, calendar or dropdown).",
                  )}
                </p>
                <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
                  {variables.map((v) => (
                    <li key={v} className="space-y-2.5 bg-panel px-3.5 py-3">
                      <div className="flex flex-col gap-2 xl:flex-row xl:items-center xl:justify-between">
                        <code className="min-w-0 truncate font-mono text-[13px] font-medium text-brand" title={`{${v}}`}>
                          {"{"}{v}{"}"}
                        </code>
                        <TypeToggle
                          value={variableTypes[v]}
                          onChange={(type) => setTypeOverrides((prev) => ({ ...prev, [v]: type }))}
                          name={v}
                        />
                      </div>
                      {variableTypes[v] === "choice" && (
                        <ChoiceOptionsEditor
                          name={v}
                          options={optionsMap[v] ?? []}
                          onChange={(list) => setOptionsMap((prev) => ({ ...prev, [v]: list }))}
                        />
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Section>
        </div>

        {/* ---------- RIGHT: settings + preview ---------- */}
        <div className="min-w-0 space-y-6 lg:sticky lg:top-24 lg:self-start">
          <Section icon={SlidersHorizontal} title={t("Réglages", "Settings")}>
            <CategoryPicker
              fallback={categories}
              value={categoryId}
              onChange={setCategoryId}
              editing={editing ?? null}
            />
            {challengeOptions.length > 0 && (
              <Field
                label={t("Défi (facultatif)", "Challenge (optional)")}
                hint={
                  challengeMismatch
                    ? t(`Ce défi est réservé à la catégorie « ${selectedChallenge?.categoryName ?? ""} ».`, `This challenge is limited to the "${selectedChallenge?.categoryName ?? ""}" category.`)
                    : selectedChallenge?.endsAt
                      ? t(`Jusqu'au ${new Date(selectedChallenge.endsAt).toLocaleDateString("fr-FR")}`, `Until ${new Date(selectedChallenge.endsAt).toLocaleDateString("en-GB")}`)
                      : undefined
                }
              >
                <select
                  value={challengeId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setChallengeId(id);
                    const ch = challengeOptions.find((c) => c.id === id);
                    if (ch?.categoryId) setCategoryId(ch.categoryId);
                  }}
                  className={cn("input cursor-pointer", challengeMismatch && "border-[#F59E0B]")}
                >
                  <option value="">{t("Aucun défi", "No challenge")}</option>
                  {challengeOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                      {c.categoryName ? ` · ${c.categoryName}` : ""}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              <ModelPicker value={aiModel} onChange={setAiModel} />
              <Field label={t("Difficulté", "Difficulty")}>
                <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="input cursor-pointer">
                  {DIFFICULTIES.map((d) => (
                    <option key={d} value={d}>{tDifficulty(d)}</option>
                  ))}
                </select>
              </Field>
              <Field label={t("Visibilité", "Visibility")}>
                <select
                  value={visibility}
                  onChange={(e) => { setVisibility(e.target.value as "team" | "private"); if (e.target.value === 'private') setAccessTeamId(''); }}
                  className="input cursor-pointer"
                >
                  <option value="team">{workspaceSlug ? t('Organisation ou équipe', 'Organization or team') : t("Publique (Tout le monde)", "Public (everyone)")}</option>
                  <option value="private">{t("Privé (moi seul)", "Private to me")}</option>
                </select>
                {workspaceSlug && visibility === 'team' && <select className="input mt-2" aria-label="Destinataires du prompt professionnel" value={accessTeamId} onChange={event => setAccessTeamId(event.target.value)}><option value="">Toute l’organisation</option>{allowedTeams.map(team => <option key={team.id} value={team.id}>Équipe · {team.name}</option>)}</select>}
              </Field>
            </div>
            <Field label={t("Tags", "Tags")} hint={`${tags.length}/8`}>
              <div className="flex min-h-[40px] flex-wrap items-center gap-1.5 rounded-[10px] border border-line bg-page p-1.5 focus-within:border-brand">
                {tags.map((tg) => (
                  <span key={tg} className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2.5 py-0.5 text-[12px] font-medium text-brand">
                    #{tg}
                    <button
                      type="button"
                      onClick={() => setTags(tags.filter((x) => x !== tg))}
                      className="cursor-pointer rounded-full hover:text-ink"
                      aria-label={t(`Retirer le tag ${tg}`, `Remove tag ${tg}`)}
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
                <input
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.key === "Enter" || e.key === ",") && tagInput.trim()) {
                      e.preventDefault();
                      addTag();
                    }
                  }}
                  onBlur={() => tagInput.trim() && addTag()}
                  placeholder={tags.length < 8 ? t("ajouter + Entrée", "add + Enter") : ""}
                  disabled={tags.length >= 8}
                  className="min-w-[110px] flex-1 bg-transparent px-1 py-0.5 text-[13px] text-ink outline-none placeholder:text-subtle/60"
                />
              </div>
            </Field>
          </Section>

          <Section icon={Eye} title={t("Aperçu en direct", "Live preview")}>
            <div className="rounded-xl border border-line bg-page p-4">
              <h3 className={cn("font-display font-semibold", title ? "text-ink" : "text-subtle/60")}>
                {title || t("Prompt sans titre", "Untitled prompt")}
              </h3>
              {description && <p className="mt-1 text-[13px] text-subtle">{description}</p>}
              <div className="mt-3 max-h-[280px] overflow-y-auto whitespace-pre-wrap break-words font-mono text-[12.5px] leading-relaxed text-ink/90">
                {body ? (
                  <HighlightedBody body={body} types={variableTypes} />
                ) : (
                  <span className="text-subtle/70">
                    {t("Le contenu de votre prompt apparaîtra ici au fil de la saisie…", "Your prompt content will appear here as you type…")}
                  </span>
                )}
              </div>
            </div>
          </Section>
        </div>
      </div>

      {/* mobile actions (desktop has them in the header) */}
      <div className="sticky bottom-24 z-20 flex justify-end rounded-2xl border border-line bg-panel p-3 shadow-soft sm:hidden">
        {actions}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- pieces */

type PickerCategory = Category & { status?: "approved" | "pending" };

/**
 * Category select + "propose a category" inline form.
 * Lists approved categories plus the member's own pending proposals.
 */
function CategoryPicker({
  fallback,
  value,
  onChange,
  editing,
}: {
  fallback: Category[];
  value: string;
  onChange: (id: string) => void;
  editing: Prompt | null;
}) {
  const { t } = useI18n();
  const api = useApi<{ categories: PickerCategory[] }>("/api/categories");
  const [added, setAdded] = useState<PickerCategory[]>([]);
  const [proposing, setProposing] = useState(false);
  const [name, setName] = useState("");
  const [why, setWhy] = useState("");
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [justSent, setJustSent] = useState<string | null>(null);

  const list = useMemo(() => {
    const base: PickerCategory[] = api.data?.categories ?? fallback;
    const ids = new Set(base.map((c) => c.id));
    const merged = [...base, ...added.filter((c) => !ids.has(c.id))];
    // a moderator editing someone else's prompt filed in a proposal they can't see
    if (editing?.categoryId && !merged.some((c) => c.id === editing.categoryId)) {
      merged.push({
        id: editing.categoryId,
        name: editing.categoryName,
        slug: editing.categorySlug,
        description: "",
        icon: "Sparkles",
        promptCount: 0,
        status: "pending",
      });
    }
    return merged;
  }, [api.data, fallback, added, editing]);

  const approved = list.filter((c) => c.status !== "pending");
  const pending = list.filter((c) => c.status === "pending");
  const selected = list.find((c) => c.id === value);

  async function propose() {
    if (name.trim().length < 2) {
      setErr(t("Donnez un nom à votre catégorie (2 caractères minimum).", "Give your category a name (2 characters minimum)."));
      return;
    }
    setSending(true);
    setErr(null);
    try {
      const res = await apiSend<{ category: PickerCategory }>("/api/categories", "POST", {
        name: name.trim(),
        description: why.trim(),
      });
      setAdded((a) => [...a, res.category]);
      onChange(res.category.id);
      setJustSent(res.category.status === "pending" ? res.category.name : null);
      setName("");
      setWhy("");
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
        <label htmlFor="axly-category" className="text-[12px] font-medium uppercase tracking-wide text-subtle">
          {t("Catégorie", "Category")}
        </label>
        {!proposing && (
          <button
            type="button"
            onClick={() => { setProposing(true); setErr(null); setJustSent(null); }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full text-[12px] font-semibold text-brand hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          >
            <Plus size={12} /> {t("Proposer une catégorie", "Suggest a category")}
          </button>
        )}
      </div>

      <select id="axly-category" value={value} onChange={(e) => onChange(e.target.value)} className="input cursor-pointer">
        {approved.map((c) => (
          <option key={c.id} value={c.id}>{c.name}</option>
        ))}
        {pending.length > 0 && (
          <optgroup label={t("Mes propositions (en attente)", "My suggestions (pending)")}>
            {pending.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} — {t("en attente", "pending")}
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
              "Cette catégorie attend la validation d'un administrateur. En attendant, votre prompt s'affiche dans « Sans catégorie » pour les autres ; il rejoindra la catégorie dès qu'elle sera validée.",
              "This category is awaiting an administrator. Meanwhile others see your prompt as \"Uncategorized\"; it joins the category as soon as it's approved.",
            )}
          </span>
        </p>
      )}

      {proposing && (
        <div className="space-y-2.5 rounded-xl border border-brand/30 bg-brand/[0.05] p-3">
          <div className="flex items-start gap-2.5">
            <AxlyMascot variant="curious" size={40} />
            <p className="text-[12.5px] leading-relaxed text-subtle">
              {t(
                "Votre catégorie n'existe pas encore ? Proposez-la : un administrateur la valide, puis elle devient visible pour tout le monde.",
                "Can't find your category? Suggest it: once an administrator approves it, everyone will see it.",
              )}
            </p>
          </div>
          <input
            value={name}
            autoFocus
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); propose(); }
              if (e.key === "Escape") setProposing(false);
            }}
            maxLength={60}
            placeholder={t("Nom de la catégorie, ex. Juridique", "Category name, e.g. Legal")}
            className="input"
            aria-label={t("Nom de la catégorie proposée", "Suggested category name")}
          />
          <input
            value={why}
            onChange={(e) => setWhy(e.target.value)}
            maxLength={200}
            placeholder={t("Pourquoi ? (facultatif) — ex. prompts pour contrats et NDA", "Why? (optional) — e.g. prompts for contracts and NDAs")}
            className="input"
            aria-label={t("Description de la catégorie", "Category description")}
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

function Section({
  icon: Icon,
  title,
  aside,
  children,
}: {
  icon: React.ElementType;
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-4 rounded-2xl border border-line bg-panel p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-display text-[15px] font-semibold text-ink">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-brand/10 text-brand">
            <Icon size={15} />
          </span>
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Field({
  label,
  hint,
  required,
  children,
}: {
  label: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center justify-between text-[12px] font-medium uppercase tracking-wide text-subtle">
        <span>
          {label}
          {required && <span className="ml-0.5 text-brand">*</span>}
        </span>
        {hint && <span className="normal-case tracking-normal tabular-nums text-subtle/70">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

function TypeToggle({
  value,
  onChange,
  name,
}: {
  value: VariableType;
  onChange: (v: VariableType) => void;
  name: string;
}) {
  const { t } = useI18n();
  const options = VARIABLE_TYPE_META.map((m) => ({ key: m.key, label: t(m.fr, m.en), icon: m.icon }));
  return (
    <div
      role="radiogroup"
      aria-label={t(`Type de la variable ${name}`, `Type of variable ${name}`)}
      className="inline-flex max-w-full shrink-0 flex-wrap self-start rounded-2xl border border-line bg-page p-0.5"
    >
      {options.map((o) => {
        const active = value === o.key;
        return (
          <button
            key={o.key}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.key)}
            className={cn(
              "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
              active ? "bg-brand text-white shadow-chunky-sm" : "text-subtle hover:text-ink",
            )}
          >
            <o.icon size={13} /> {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Values offered for a "Liste de choix" variable: chips + an input (Enter or comma adds). */
function ChoiceOptionsEditor({
  name,
  options,
  onChange,
}: {
  name: string;
  options: string[];
  onChange: (list: string[]) => void;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState("");
  const full = options.length >= 20;

  function add(raw: string) {
    const parts = raw.split(",").map((s) => s.trim().slice(0, 80)).filter(Boolean);
    if (parts.length === 0) return;
    const next = [...options];
    for (const p of parts) {
      if (next.length >= 20) break;
      if (!next.some((o) => o.toLowerCase() === p.toLowerCase())) next.push(p);
    }
    onChange(next);
    setDraft("");
  }

  return (
    <div className="rounded-lg border border-line bg-page p-2.5">
      <p className="mb-2 text-[12px] text-subtle">
        {t("Valeurs proposées dans le menu déroulant :", "Values offered in the dropdown:")}
      </p>
      {options.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5">
          {options.map((o) => (
            <li
              key={o}
              className="inline-flex items-center gap-1 rounded-full border border-line bg-panel py-0.5 pl-2.5 pr-1 text-[12px] font-medium text-ink"
            >
              {o}
              <button
                type="button"
                onClick={() => onChange(options.filter((x) => x !== o))}
                aria-label={t(`Retirer ${o}`, `Remove ${o}`)}
                className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-subtle hover:bg-[var(--axly-elevated)] hover:text-[#EF5350] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
              >
                <X size={11} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add(draft);
            }
          }}
          disabled={full}
          maxLength={200}
          aria-label={t(`Ajouter une valeur à ${name}`, `Add a value to ${name}`)}
          placeholder={full ? t("20 valeurs maximum", "20 values max") : t("p. ex. formel, amical, neutre", "e.g. formal, friendly, neutral")}
          className="h-8 min-w-0 flex-1 rounded-md border border-line bg-panel px-2.5 text-[13px] text-ink placeholder:text-subtle/60 focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand/30"
        />
        <button
          type="button"
          onClick={() => add(draft)}
          disabled={full || !draft.trim()}
          className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-line px-2.5 text-[12px] font-semibold text-subtle transition-colors hover:border-brand/40 hover:text-brand disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus size={13} /> {t("Ajouter", "Add")}
        </button>
      </div>
      {options.length === 0 && (
        <p className="mt-2 text-[11.5px] text-[#B45309]">
          {t(
            "Sans valeur, un champ texte libre sera proposé à la place du menu.",
            "Without values, a free text field is shown instead of the dropdown.",
          )}
        </p>
      )}
    </div>
  );
}

/** Body with {variables} rendered as chips tagged by type. */
function HighlightedBody({ body, types }: { body: string; types: Record<string, VariableType> }) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of body.matchAll(VAR_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) parts.push(body.slice(last, idx));
    const name = m[1].trim();
    const isText = (types[name] ?? "text") === "text";
    const Icon = variableTypeMeta(types[name]).icon;
    parts.push(
      <span
        key={`v${i++}`}
        className={cn(
          "inline-flex items-center gap-0.5 rounded-md px-1 font-semibold",
          isText ? "bg-brand/10 text-brand" : "border border-line bg-[var(--axly-elevated)] text-ink",
        )}
      >
        <Icon size={10} />
        {name}
      </span>,
    );
    last = idx + m[0].length;
  }
  if (last < body.length) parts.push(body.slice(last));
  return <>{parts}</>;
}

/** Celebration modal after a first publish */
export function FirstPromptCelebration({
  open,
  onClose,
  onExplore,
}: {
  open: boolean;
  onClose: () => void;
  onExplore: () => void;
}) {
  const { t } = useI18n();
  return (
    <Modal open={open} onClose={onClose}>
      <div className="flex flex-col items-center gap-3 p-8 text-center">
        <AxlyMascot variant="celebrate" size={120} className="anim-float" />
        <h2 className="font-display text-xl font-bold text-ink">{t("Votre premier prompt est en ligne ! 🎉", "Your first prompt is live! 🎉")}</h2>
        <p className="max-w-sm text-sm text-subtle">
          {t(
            "Axly est fier de vous. Votre prompt est désormais dans le hub — plus il reçoit d'avis, plus il grimpe vers le podium du Top 3.",
            "Axly is proud of you. Your prompt is now in the hub — the more reviews it gets, the closer it climbs to the Top 3 podium."
          )}
        </p>
        <div className="flex gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>{t("Continuer à créer", "Keep crafting")}</Button>
          <Button onClick={onExplore}>{t("Explorer le hub", "Explore the hub")}</Button>
        </div>
      </div>
    </Modal>
  );
}
