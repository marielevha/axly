"use client";
import { scopedFetch } from '@/lib/workspace-client';


import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, FlaskConical, Save, Upload, History, Loader2, AlertTriangle, CheckCircle2, X, Search } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { apiSend } from "@/lib/client";
import { cn } from "@/lib/utils";
import {
  BADGE_CATEGORIES,
  BADGE_CATEGORY_LABELS,
  BADGE_STYLES,
  DEFAULT_DESIGN,
  RARITIES,
  RARITY_META,
  SHAPES,
  analyzeTree,
  describeTree,
  emptyTree,
  type BadgeCategory,
  type BadgeDesign,
  type NameLookup,
  type Rarity,
  type RuleGroup,
  type StudioBadge,
} from "@/lib/badge-rules";
import { BadgeVisual, ICON_LIBRARY, RarityPill } from "@/components/axly/BadgeVisual";
import { Button, Card, Modal } from "@/components/axly/ui";
import { RuleBuilder, type Option } from "@/components/axly/studio/RuleBuilder";
import {
  Field,
  Toggle,
  StatusPill,
  ErrorNote,
  inputCls,
  selectCls,
  textareaCls,
  fmtDate,
  toLocalInput,
  fromLocalInput,
} from "@/components/axly/studio/shared";

interface SimulationResult {
  eligible: number;
  total: number;
  sample: Array<{ email: string; name: string; progress: number }>;
  close: Array<{ email: string; name: string; progress: number; label: string | null }>;
  issues: string[];
  errors: string[];
  criteria: string[];
  user?: { email: string; name: string; met: boolean; progress: number; label: string | null; values: Array<{ label: string; value: number }> };
}

interface Version {
  id: string;
  version: number;
  applyMode: string;
  changedBy: string;
  note: string | null;
  createdAt: string;
  tree: RuleGroup;
}

interface FormState {
  name: string;
  nameEn: string;
  description: string;
  descriptionEn: string;
  message: string;
  messageEn: string;
  rarity: Rarity;
  category: BadgeCategory;
  startsAt: string;
  endsAt: string;
  visibleOnProfile: boolean;
  repeatable: boolean;
  repeatPeriod: "none" | "weekly" | "monthly";
  temporary: boolean;
  design: BadgeDesign;
  tree: RuleGroup;
}

const EMOJIS = ["🏅", "🚀", "🔥", "💡", "⭐", "🏆", "🎯", "💬", "🤝", "🧠", "✨", "🎉"];
const MAX_IMAGE = 500 * 1024;

function blankForm(): FormState {
  return {
    name: "",
    nameEn: "",
    description: "",
    descriptionEn: "",
    message: "",
    messageEn: "",
    rarity: "common",
    category: "contribution",
    startsAt: "",
    endsAt: "",
    visibleOnProfile: true,
    repeatable: false,
    repeatPeriod: "none",
    temporary: false,
    design: { ...DEFAULT_DESIGN },
    tree: emptyTree(),
  };
}

function fromBadge(b: StudioBadge): FormState {
  return {
    name: b.name,
    nameEn: b.nameEn,
    description: b.description,
    descriptionEn: b.descriptionEn,
    message: b.message,
    messageEn: b.messageEn,
    rarity: b.rarity,
    category: b.category,
    startsAt: toLocalInput(b.startsAt),
    endsAt: toLocalInput(b.endsAt),
    visibleOnProfile: b.visibleOnProfile,
    repeatable: b.repeatable,
    repeatPeriod: b.repeatPeriod,
    temporary: b.temporary,
    design: { ...b.design },
    tree: b.tree,
  };
}

function stripIds(n: unknown): unknown {
  if (Array.isArray(n)) return n.map(stripIds);
  if (n && typeof n === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(n)) if (k !== "id") o[k] = stripIds(v);
    return o;
  }
  return n;
}

export function BadgeEditor({
  badgeId,
  categories,
  challenges,
  onBack,
  onSaved,
}: {
  badgeId: string | null;
  categories: Option[];
  challenges: Option[];
  onBack: () => void;
  onSaved: (b: StudioBadge) => void;
}) {
  const { t, lang } = useI18n();
  const [form, setForm] = useState<FormState>(blankForm);
  const [original, setOriginal] = useState<StudioBadge | null>(null);
  const [versions, setVersions] = useState<Version[]>([]);
  const [loading, setLoading] = useState(!!badgeId);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [imageData, setImageData] = useState<string | null | undefined>(undefined);
  const [askApply, setAskApply] = useState(false);
  const [note, setNote] = useState("");
  const [sim, setSim] = useState<SimulationResult | null>(null);
  const [simLoading, setSimLoading] = useState(false);
  const [simEmail, setSimEmail] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    setSim(null);
    setImageData(undefined);
    setError(null);
    if (!badgeId) {
      setForm(blankForm());
      setOriginal(null);
      setVersions([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    scopedFetch(`/api/studio/badges/${badgeId}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { badge?: StudioBadge; versions?: Version[]; error?: string }) => {
        if (cancelled) return;
        if (!d.badge) {
          setError(d.error ?? t("Badge introuvable.", "Badge not found."));
          return;
        }
        setOriginal(d.badge);
        setForm(fromBadge(d.badge));
        setVersions(d.versions ?? []);
      })
      .catch(() => !cancelled && setError(t("Chargement impossible.", "Could not load.")))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [badgeId]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));
  const setDesign = (patch: Partial<BadgeDesign>) => setForm((f) => ({ ...f, design: { ...f.design, ...patch } }));

  const names: NameLookup = useMemo(
    () => ({
      categories: Object.fromEntries(categories.map((c) => [c.id, c.label])),
      challenges: Object.fromEntries(challenges.map((c) => [c.id, c.label])),
    }),
    [categories, challenges],
  );
  const criteria = useMemo(() => describeTree(form.tree, lang, names), [form.tree, lang, names]);
  const issues = useMemo(() => analyzeTree(form.tree, lang), [form.tree, lang]);

  const previewDesign: BadgeDesign = useMemo(() => {
    if (form.design.iconType !== "image") return form.design;
    if (typeof imageData === "string") return { ...form.design, imageUrl: imageData };
    if (imageData === null) return { ...form.design, imageUrl: null };
    return form.design;
  }, [form.design, imageData]);

  const ruleChanged = !!original && JSON.stringify(stripIds(original.tree)) !== JSON.stringify(stripIds(form.tree));
  const isActive = original?.status === "active";

  const onFile = (file: File | undefined) => {
    if (!file) return;
    if (!["image/png", "image/svg+xml"].includes(file.type)) {
      setError(t("Seuls les fichiers PNG ou SVG sont acceptés.", "Only PNG or SVG files are accepted."));
      return;
    }
    if (file.size > MAX_IMAGE) {
      setError(t("L'image dépasse 500 Ko.", "The image exceeds 500 KB."));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setError(null);
      setImageData(String(reader.result));
      setDesign({ iconType: "image" });
    };
    reader.readAsDataURL(file);
  };

  const payload = (extra: Record<string, unknown> = {}) => ({
    ...form,
    startsAt: fromLocalInput(form.startsAt),
    endsAt: fromLocalInput(form.endsAt),
    repeatPeriod: form.repeatable ? (form.repeatPeriod === "none" ? "monthly" : form.repeatPeriod) : "none",
    ...(imageData !== undefined ? { imageData } : {}),
    ...extra,
  });

  const save = async (applyMode?: "future" | "recompute") => {
    setError(null);
    setSavedMsg(null);
    if (form.name.trim().length < 2) {
      setError(t("Le nom doit contenir au moins 2 caractères.", "The name needs at least 2 characters."));
      return;
    }
    if (form.design.iconType === "image" && !previewDesign.imageUrl) {
      setError(t("Ajoutez une image PNG ou SVG, ou choisissez une icône.", "Upload a PNG or SVG image, or pick an icon."));
      return;
    }
    if (isActive && ruleChanged && !applyMode) {
      setAskApply(true);
      return;
    }
    setSaving(true);
    try {
      if (original) {
        const res = await apiSend<{ badge: StudioBadge; recompute: { awarded: number } | null }>(
          `/api/studio/badges/${original.id}`,
          "PATCH",
          payload({ applyMode: applyMode ?? "future", note }),
        );
        setOriginal(res.badge);
        setForm(fromBadge(res.badge));
        setImageData(undefined);
        setNote("");
        setSavedMsg(
          res.recompute
            ? t(`Enregistré. Recalcul effectué : ${res.recompute.awarded} nouvelle(s) attribution(s).`, `Saved. Recomputed: ${res.recompute.awarded} new award(s).`)
            : t("Modifications enregistrées.", "Changes saved."),
        );
        scopedFetch(`/api/studio/badges/${original.id}`, { cache: "no-store" })
          .then((r) => r.json())
          .then((d: { versions?: Version[] }) => setVersions(d.versions ?? []))
          .catch(() => undefined);
        onSaved(res.badge);
      } else {
        const res = await apiSend<{ badge: StudioBadge }>("/api/studio/badges", "POST", payload());
        setSavedMsg(t("Brouillon créé. Activez-le quand il est prêt.", "Draft created. Activate it when ready."));
        onSaved(res.badge);
      }
      setAskApply(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Échec de l'enregistrement.", "Save failed."));
    } finally {
      setSaving(false);
    }
  };

  const simulate = async (withUser = false) => {
    setSimLoading(true);
    try {
      const res = await apiSend<SimulationResult>("/api/studio/simulate", "POST", {
        tree: form.tree,
        repeatable: form.repeatable,
        repeatPeriod: form.repeatable ? form.repeatPeriod : "none",
        startsAt: fromLocalInput(form.startsAt),
        endsAt: fromLocalInput(form.endsAt),
        userEmail: withUser && simEmail.trim() ? simEmail.trim() : null,
      });
      setSim(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Simulation impossible.", "Simulation failed."));
    } finally {
      setSimLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-subtle">
        <Loader2 className="animate-spin" size={20} />
      </div>
    );
  }

  const displayName = (lang === "en" && form.nameEn) || form.name || t("Nouveau badge", "New badge");
  const displayDesc = (lang === "en" && form.descriptionEn) || form.description;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft size={14} /> {t("Retour aux badges", "Back to badges")}
        </Button>
        {original && <StatusPill status={original.status} lang={lang} />}
        {original && (
          <span className="text-[12px] text-subtle">
            {t("Règle v", "Rule v")}
            {original.ruleVersion} · {original.holders} {t("détenteur(s)", "holder(s)")}
          </span>
        )}
        <div className="ml-auto flex gap-2">
          <Button size="sm" onClick={() => save()} disabled={saving}>
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            {original ? t("Enregistrer", "Save") : t("Créer le brouillon", "Create draft")}
          </Button>
        </div>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}
      {savedMsg && (
        <p className="flex items-center gap-2 rounded-lg border border-[#16A34A]/30 bg-[#16A34A]/10 px-3 py-2 text-[12.5px] text-[#16A34A]">
          <CheckCircle2 size={14} /> {savedMsg}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          {/* Identity */}
          <Card className="space-y-3 p-4">
            <h3 className="font-display text-[15px] font-semibold text-ink">{t("Identité", "Identity")}</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("Nom (FR) *", "Name (FR) *")}>
                <input className={inputCls} maxLength={60} value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Ex. Mentor de la semaine" />
              </Field>
              <Field label={t("Nom (EN)", "Name (EN)")} hint={t("Facultatif — le nom FR est utilisé sinon.", "Optional — falls back to the French name.")}>
                <input className={inputCls} maxLength={60} value={form.nameEn} onChange={(e) => set("nameEn", e.target.value)} placeholder="e.g. Mentor of the week" />
              </Field>
              <Field label={t("Description (FR)", "Description (FR)")}>
                <textarea className={textareaCls} rows={2} maxLength={240} value={form.description} onChange={(e) => set("description", e.target.value)} />
              </Field>
              <Field label={t("Description (EN)", "Description (EN)")}>
                <textarea className={textareaCls} rows={2} maxLength={240} value={form.descriptionEn} onChange={(e) => set("descriptionEn", e.target.value)} />
              </Field>
              <Field label={t("Message de félicitations (FR)", "Congratulation message (FR)")} hint={t("Affiché dans la notification et l'e-mail.", "Shown in the notification and email.")}>
                <textarea className={textareaCls} rows={2} maxLength={500} value={form.message} onChange={(e) => set("message", e.target.value)} />
              </Field>
              <Field label={t("Message de félicitations (EN)", "Congratulation message (EN)")}>
                <textarea className={textareaCls} rows={2} maxLength={500} value={form.messageEn} onChange={(e) => set("messageEn", e.target.value)} />
              </Field>
              <Field label={t("Rareté", "Rarity")}>
                <select className={selectCls} value={form.rarity} onChange={(e) => set("rarity", e.target.value as Rarity)}>
                  {RARITIES.map((r) => (
                    <option key={r} value={r}>
                      {lang === "fr" ? RARITY_META[r].fr : RARITY_META[r].en}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t("Catégorie", "Category")}>
                <select className={selectCls} value={form.category} onChange={(e) => set("category", e.target.value as BadgeCategory)}>
                  {BADGE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {lang === "fr" ? BADGE_CATEGORY_LABELS[c].fr : BADGE_CATEGORY_LABELS[c].en}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </Card>

          {/* Design */}
          <Card className="space-y-3 p-4">
            <h3 className="font-display text-[15px] font-semibold text-ink">{t("Design", "Design")}</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("Forme", "Shape")}>
                <div className="flex flex-wrap gap-2">
                  {SHAPES.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setDesign({ shape: s })}
                      aria-pressed={form.design.shape === s}
                      className={cn(
                        "cursor-pointer rounded-lg border p-1.5 transition-colors",
                        form.design.shape === s ? "border-brand bg-brand/10" : "border-line hover:border-brand/50",
                      )}
                      title={s}
                    >
                      <BadgeVisual design={{ ...previewDesign, shape: s, showMascot: false }} rarity={form.rarity} size={36} />
                    </button>
                  ))}
                </div>
              </Field>
              <Field label={t("Style", "Style")}>
                <div className="inline-flex rounded-full border border-line bg-page p-0.5">
                  {BADGE_STYLES.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setDesign({ style: s })}
                      className={cn(
                        "cursor-pointer rounded-full px-3 py-1 text-[12px] font-semibold transition-colors",
                        form.design.style === s ? "bg-brand text-white" : "text-subtle hover:text-ink",
                      )}
                    >
                      {s === "solid" ? t("Plein", "Solid") : s === "soft" ? t("Doux", "Soft") : t("Contour", "Outline")}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label={t("Couleur principale", "Primary colour")}>
                <div className="flex items-center gap-2">
                  <input type="color" value={form.design.primaryColor} onChange={(e) => setDesign({ primaryColor: e.target.value.toUpperCase() })} className="h-9 w-12 cursor-pointer rounded-md border border-line bg-panel p-0.5" aria-label={t("Couleur principale", "Primary colour")} />
                  <input className={cn(inputCls, "font-mono uppercase")} value={form.design.primaryColor} maxLength={7} onChange={(e) => setDesign({ primaryColor: e.target.value })} />
                </div>
              </Field>
              <Field label={t("Couleur secondaire", "Secondary colour")}>
                <div className="flex items-center gap-2">
                  <input type="color" value={form.design.secondaryColor} onChange={(e) => setDesign({ secondaryColor: e.target.value.toUpperCase() })} className="h-9 w-12 cursor-pointer rounded-md border border-line bg-panel p-0.5" aria-label={t("Couleur secondaire", "Secondary colour")} />
                  <input className={cn(inputCls, "font-mono uppercase")} value={form.design.secondaryColor} maxLength={7} onChange={(e) => setDesign({ secondaryColor: e.target.value })} />
                </div>
              </Field>
            </div>

            <div className="space-y-2">
              <div className="inline-flex rounded-full border border-line bg-page p-0.5">
                {(["icon", "emoji", "image"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setDesign({ iconType: k, iconValue: k === "icon" ? (ICON_LIBRARY[form.design.iconValue] ? form.design.iconValue : "Award") : k === "emoji" ? "🏅" : form.design.iconValue })}
                    className={cn(
                      "cursor-pointer rounded-full px-3 py-1 text-[12px] font-semibold transition-colors",
                      form.design.iconType === k ? "bg-brand text-white" : "text-subtle hover:text-ink",
                    )}
                  >
                    {k === "icon" ? t("Icône", "Icon") : k === "emoji" ? "Emoji" : t("Image", "Image")}
                  </button>
                ))}
              </div>

              {form.design.iconType === "icon" && (
                <div className="grid max-h-44 grid-cols-8 gap-1 overflow-y-auto rounded-lg border border-line bg-page p-2 sm:grid-cols-12">
                  {Object.entries(ICON_LIBRARY).map(([name, Icon]) => (
                    <button
                      key={name}
                      type="button"
                      title={name}
                      onClick={() => setDesign({ iconValue: name })}
                      className={cn(
                        "flex aspect-square cursor-pointer items-center justify-center rounded-md transition-colors",
                        form.design.iconValue === name ? "bg-brand text-white" : "text-ink hover:bg-[var(--axly-elevated)]",
                      )}
                    >
                      <Icon size={16} />
                    </button>
                  ))}
                </div>
              )}
              {form.design.iconType === "emoji" && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setDesign({ iconValue: em })}
                      className={cn(
                        "flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border text-lg",
                        form.design.iconValue === em ? "border-brand bg-brand/10" : "border-line hover:border-brand/50",
                      )}
                    >
                      {em}
                    </button>
                  ))}
                  <input className={cn(inputCls, "w-24")} value={form.design.iconValue} onChange={(e) => setDesign({ iconValue: e.target.value })} aria-label="Emoji" />
                </div>
              )}
              {form.design.iconType === "image" && (
                <div className="flex flex-wrap items-center gap-2">
                  <input ref={fileRef} type="file" accept="image/png,image/svg+xml" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
                  <Button variant="outline" size="sm" type="button" onClick={() => fileRef.current?.click()}>
                    <Upload size={14} /> {t("Importer PNG / SVG", "Upload PNG / SVG")}
                  </Button>
                  {previewDesign.imageUrl && (
                    <Button variant="ghost" size="sm" type="button" onClick={() => setImageData(null)}>
                      <X size={14} /> {t("Retirer l'image", "Remove image")}
                    </Button>
                  )}
                  <span className="text-[11px] text-subtle">{t("500 Ko maximum. Les SVG contenant du script sont refusés.", "500 KB max. SVGs with scripts are rejected.")}</span>
                </div>
              )}
            </div>
            <Toggle
              checked={form.design.showMascot}
              onChange={(v) => setDesign({ showMascot: v })}
              label={t("Afficher la mascotte Axly", "Show the Axly mascot")}
              hint={t("Un petit Axly fier accompagne le badge.", "A proud little Axly sits on the badge.")}
            />
          </Card>

          {/* Rules */}
          <Card className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-[15px] font-semibold text-ink">{t("Conditions d'obtention", "Earning conditions")}</h3>
              {isActive && ruleChanged && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#F59E0B]/15 px-2 py-0.5 text-[11px] font-semibold text-[#B45309]">
                  <AlertTriangle size={12} /> {t("Règle modifiée — non enregistrée", "Rule changed — unsaved")}
                </span>
              )}
            </div>
            <RuleBuilder tree={form.tree} onChange={(tree) => set("tree", tree)} categories={categories} challenges={challenges} />
            {issues.length > 0 && (
              <ul className="space-y-1 rounded-lg border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-2.5 text-[12px] text-[#B45309]">
                {issues.map((i) => (
                  <li key={i} className="flex gap-1.5">
                    <AlertTriangle size={13} className="mt-0.5 shrink-0" /> {i}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* Settings */}
          <Card className="space-y-3 p-4">
            <h3 className="font-display text-[15px] font-semibold text-ink">{t("Disponibilité", "Availability")}</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("Début (facultatif)", "Start (optional)")}>
                <input type="datetime-local" className={inputCls} value={form.startsAt} onChange={(e) => set("startsAt", e.target.value)} />
              </Field>
              <Field label={t("Fin (facultatif)", "End (optional)")}>
                <input type="datetime-local" className={inputCls} value={form.endsAt} onChange={(e) => set("endsAt", e.target.value)} />
              </Field>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Toggle checked={form.visibleOnProfile} onChange={(v) => set("visibleOnProfile", v)} label={t("Visible sur le profil", "Visible on profile")} hint={t("Affiché sur la carte du membre dans la communauté.", "Shown on the member card in Community.")} />
              <Toggle checked={form.temporary} onChange={(v) => set("temporary", v)} label={t("Badge temporaire", "Temporary badge")} hint={t("Retiré automatiquement quand les conditions ne sont plus remplies.", "Removed automatically when conditions are no longer met.")} />
              <Toggle
                checked={form.repeatable}
                onChange={(v) => setForm((f) => ({ ...f, repeatable: v, repeatPeriod: v ? (f.repeatPeriod === "none" ? "monthly" : f.repeatPeriod) : "none" }))}
                label={t("Peut être gagné plusieurs fois", "Can be earned several times")}
                hint={t("Une fois par période, sur l'activité de la période.", "Once per period, based on that period's activity.")}
              />
              {form.repeatable && (
                <Field label={t("Période", "Period")}>
                  <select className={selectCls} value={form.repeatPeriod} onChange={(e) => set("repeatPeriod", e.target.value as "weekly" | "monthly")}>
                    <option value="weekly">{t("Chaque semaine", "Every week")}</option>
                    <option value="monthly">{t("Chaque mois", "Every month")}</option>
                  </select>
                </Field>
              )}
            </div>
          </Card>

          {/* Versions */}
          {original && versions.length > 0 && (
            <Card className="space-y-2 p-4">
              <h3 className="flex items-center gap-2 font-display text-[15px] font-semibold text-ink">
                <History size={15} /> {t("Historique des versions", "Version history")}
              </h3>
              <ul className="divide-y divide-line">
                {versions.map((v) => (
                  <li key={v.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-[12.5px]">
                    <span className="rounded-full bg-[var(--axly-elevated)] px-2 py-0.5 font-mono text-[11px] font-semibold text-ink">v{v.version}</span>
                    <span className="text-ink">{v.note || "—"}</span>
                    {v.applyMode === "recompute" && (
                      <span className="rounded-full bg-brand/10 px-2 py-0.5 text-[10.5px] font-semibold text-brand">{t("recalculé", "recomputed")}</span>
                    )}
                    <span className="ml-auto text-subtle">
                      {v.changedBy} · {fmtDate(v.createdAt, lang, true)}
                    </span>
                    <button
                      type="button"
                      className="cursor-pointer text-[11.5px] font-semibold text-brand hover:underline"
                      onClick={() => set("tree", v.tree)}
                    >
                      {t("Reprendre cette règle", "Use this rule")}
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        {/* Sticky preview + test */}
        <div className="space-y-4 lg:sticky lg:top-4 lg:self-start">
          <Card className="p-4">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-subtle">{t("Aperçu en direct", "Live preview")}</p>
            <div className="flex flex-col items-center gap-2 rounded-xl bg-page py-5 text-center">
              <BadgeVisual design={previewDesign} rarity={form.rarity} size={96} />
              <p className="font-display text-[15px] font-semibold text-ink">{displayName}</p>
              <RarityPill rarity={form.rarity} lang={lang} />
              {displayDesc && <p className="max-w-[240px] px-3 text-[12px] text-subtle">{displayDesc}</p>}
            </div>
            <div className="mt-3 flex items-center justify-center gap-3">
              <BadgeVisual design={previewDesign} rarity={form.rarity} size={40} />
              <BadgeVisual design={previewDesign} rarity={form.rarity} size={28} />
              <BadgeVisual design={previewDesign} rarity={form.rarity} size={40} locked />
            </div>
            <div className="mt-3 border-t border-line pt-3">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-subtle">{t("En clair", "In plain words")}</p>
              <ul className="space-y-1 text-[12.5px] leading-snug text-ink">
                {criteria.map((c, i) => (
                  <li key={i}>• {c}</li>
                ))}
              </ul>
            </div>
          </Card>

          <Card className="space-y-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                <FlaskConical size={15} className="text-brand" /> {t("Tester les critères", "Test the criteria")}
              </p>
              <Button size="sm" variant="outline" onClick={() => simulate(false)} disabled={simLoading}>
                {simLoading ? <Loader2 size={13} className="animate-spin" /> : null}
                {t("Simuler", "Simulate")}
              </Button>
            </div>
            <p className="text-[11px] text-subtle">{t("La simulation n'attribue aucun badge.", "Simulations never award badges.")}</p>
            <div className="flex gap-2">
              <input className={inputCls} placeholder={t("E-mail d'un membre", "Member email")} value={simEmail} onChange={(e) => setSimEmail(e.target.value)} />
              <Button size="sm" variant="ghost" onClick={() => simulate(true)} disabled={simLoading || !simEmail.trim()} aria-label={t("Tester ce membre", "Test this member")}>
                <Search size={14} />
              </Button>
            </div>
            {sim && (
              <div className="space-y-3 text-[12.5px]">
                {sim.errors.length > 0 && <ErrorNote>{sim.errors.join(" ")}</ErrorNote>}
                <div className="rounded-lg bg-page p-3 text-center">
                  <p className="font-display text-2xl font-bold tabular-nums text-ink">
                    {sim.eligible}
                    <span className="text-[14px] font-medium text-subtle"> / {sim.total}</span>
                  </p>
                  <p className="text-[11.5px] text-subtle">{t("membres l'obtiendraient aujourd'hui", "members would earn it today")}</p>
                </div>
                {sim.issues.length > 0 && (
                  <ul className="space-y-1 text-[11.5px] text-[#B45309]">
                    {sim.issues.map((i) => (
                      <li key={i}>⚠ {i}</li>
                    ))}
                  </ul>
                )}
                {sim.user && (
                  <div className="rounded-lg border border-line p-2.5">
                    <p className="flex items-center gap-1.5 font-semibold text-ink">
                      {sim.user.met ? <CheckCircle2 size={14} className="text-[#16A34A]" /> : <X size={14} className="text-[#DC2626]" />}
                      {sim.user.name} — {sim.user.met ? t("éligible", "eligible") : `${Math.round(sim.user.progress * 100)} %`}
                    </p>
                    <ul className="mt-1 space-y-0.5 text-[11.5px] text-subtle">
                      {sim.user.values.map((v, i) => (
                        <li key={i} className="flex justify-between gap-2">
                          <span className="truncate">{v.label}</span>
                          <span className="font-mono tabular-nums text-ink">{v.value}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {sim.sample.length > 0 && (
                  <div>
                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-subtle">{t("Exemples d'éligibles", "Eligible examples")}</p>
                    <p className="text-ink">{sim.sample.map((s) => s.name).join(", ")}</p>
                  </div>
                )}
                {sim.close.length > 0 && (
                  <div>
                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-subtle">{t("Presque éligibles", "Almost eligible")}</p>
                    <ul className="space-y-1">
                      {sim.close.map((c) => (
                        <li key={c.email} className="flex justify-between gap-2">
                          <span className="truncate text-ink">{c.name}</span>
                          <span className="shrink-0 tabular-nums text-subtle">{c.label ?? `${Math.round(c.progress * 100)} %`}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>
      </div>

      <Modal open={askApply} onClose={() => setAskApply(false)}>
        <div className="space-y-4 p-5">
          <h3 className="font-display text-lg font-semibold text-ink">{t("Appliquer la nouvelle règle", "Apply the new rule")}</h3>
          <p className="text-[13px] text-subtle">
            {t(
              `Ce badge est actif et détenu par ${original?.holders ?? 0} membre(s). Comment appliquer la règle modifiée ?`,
              `This badge is active and held by ${original?.holders ?? 0} member(s). How should the changed rule apply?`,
            )}
          </p>
          <Field label={t("Note de version (facultatif)", "Version note (optional)")}>
            <input className={inputCls} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("Ex. Seuil relevé à 10", "e.g. Threshold raised to 10")} />
          </Field>
          <div className="grid gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => save("future")}
              className="cursor-pointer rounded-xl border border-line p-3 text-left transition-colors hover:border-brand"
            >
              <span className="block text-[13.5px] font-semibold text-ink">{t("Seulement pour l'avenir", "Future only")}</span>
              <span className="block text-[12px] text-subtle">{t("Les badges déjà attribués sont conservés.", "Badges already awarded are kept.")}</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => save("recompute")}
              className="cursor-pointer rounded-xl border border-line p-3 text-left transition-colors hover:border-brand"
            >
              <span className="block text-[13.5px] font-semibold text-ink">{t("Recalculer pour tout le monde", "Recompute for everyone")}</span>
              <span className="block text-[12px] text-subtle">
                {t(
                  "Les nouveaux éligibles le reçoivent ; les attributions automatiques qui ne remplissent plus la règle sont retirées. Les attributions manuelles ne sont jamais touchées.",
                  "Newly eligible members receive it; automatic awards that no longer qualify are revoked. Manual awards are never touched.",
                )}
              </span>
            </button>
          </div>
          <div className="flex justify-end">
            <Button variant="ghost" size="sm" onClick={() => setAskApply(false)}>
              {t("Annuler", "Cancel")}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
