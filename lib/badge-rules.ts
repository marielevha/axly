// ---------------------------------------------------------------------------
// Badge Studio — rule model shared by the browser (editor) and the server
// (engine). Rules are plain JSON trees that are validated and INTERPRETED:
// no code is ever generated or executed from them.
// ---------------------------------------------------------------------------

export type Lang = "fr" | "en";

export const OPERATORS = ["gte", "gt", "eq", "lt", "between", "at_least_once"] as const;
export type Operator = (typeof OPERATORS)[number];

export const METRIC_KEYS = [
  "prompts_published",
  "prompts_min_rating",
  "avg_rating",
  "reviews_received",
  "comments_written",
  "reviews_given",
  "feedback_given",
  "copies_received",
  "favorites_received",
  "top3_prompts",
  "active_days",
  "category_prompts",
  "challenge_participations",
  "best_launch_copies",
] as const;
export type MetricKey = (typeof METRIC_KEYS)[number];

export interface ConditionParams {
  categoryId?: string;
  challengeId?: string;
  windowDays?: number;
  minRating?: number;
  minReviews?: number;
  days?: number;
}

export interface RuleCondition {
  type: "condition";
  id: string;
  metric: MetricKey;
  operator: Operator;
  value: number;
  value2?: number | null;
  params?: ConditionParams;
}

export interface RuleGroup {
  type: "group";
  id: string;
  op: "AND" | "OR";
  children: RuleNode[];
}

export type RuleNode = RuleGroup | RuleCondition;

export const MAX_DEPTH = 3;
export const MAX_CONDITIONS = 20;

type ParamKey = keyof ConditionParams;

export interface MetricInfo {
  key: MetricKey;
  fr: string;
  en: string;
  /** Unit shown in progress labels ("7 / 10 prompts publiés"). */
  unitFr: string;
  unitEn: string;
  params: ParamKey[];
  /** Upper bound of a meaningful value (avg rating ≤ 5). */
  max?: number;
  decimals?: boolean;
  required?: ParamKey[];
  hintFr: string;
  hintEn: string;
}

export const METRICS: MetricInfo[] = [
  {
    key: "prompts_published",
    fr: "Prompts publiés",
    en: "Published prompts",
    unitFr: "prompts publiés",
    unitEn: "published prompts",
    params: ["categoryId", "windowDays"],
    hintFr: "Prompts au statut publié (les brouillons ne comptent pas).",
    hintEn: "Prompts with the published status (drafts never count).",
  },
  {
    key: "prompts_min_rating",
    fr: "Prompts bien notés",
    en: "Well-rated prompts",
    unitFr: "prompts bien notés",
    unitEn: "well-rated prompts",
    params: ["minRating", "minReviews", "categoryId"],
    hintFr: "Prompts publiés dont la note moyenne atteint le minimum, avec assez d'avis.",
    hintEn: "Published prompts whose average rating reaches the minimum, with enough reviews.",
  },
  {
    key: "avg_rating",
    fr: "Note moyenne reçue",
    en: "Average rating received",
    unitFr: "de note moyenne",
    unitEn: "average rating",
    params: ["minReviews"],
    max: 5,
    decimals: true,
    hintFr: "Moyenne de tous les avis reçus (0 tant que le nombre minimum d'avis n'est pas atteint).",
    hintEn: "Average of all reviews received (0 until the minimum number of reviews is reached).",
  },
  {
    key: "reviews_received",
    fr: "Avis reçus",
    en: "Reviews received",
    unitFr: "avis reçus",
    unitEn: "reviews received",
    params: ["windowDays"],
    hintFr: "Avis laissés par les autres membres sur vos prompts publiés.",
    hintEn: "Reviews left by other members on your published prompts.",
  },
  {
    key: "comments_written",
    fr: "Commentaires constructifs",
    en: "Constructive comments",
    unitFr: "commentaires constructifs",
    unitEn: "constructive comments",
    params: ["windowDays"],
    hintFr: "Commentaires d'au moins 40 caractères sur les prompts des autres.",
    hintEn: "Comments of 40+ characters on other people's prompts.",
  },
  {
    key: "reviews_given",
    fr: "Avis donnés",
    en: "Reviews given",
    unitFr: "avis donnés",
    unitEn: "reviews given",
    params: ["windowDays"],
    hintFr: "Avis laissés sur les prompts des autres.",
    hintEn: "Reviews left on other people's prompts.",
  },
  {
    key: "feedback_given",
    fr: "Retours donnés (avis + commentaires)",
    en: "Feedback given (reviews + comments)",
    unitFr: "retours donnés",
    unitEn: "pieces of feedback",
    params: ["windowDays"],
    hintFr: "Avis donnés + commentaires constructifs.",
    hintEn: "Reviews given + constructive comments.",
  },
  {
    key: "copies_received",
    fr: "Copies reçues",
    en: "Copies received",
    unitFr: "copies reçues",
    unitEn: "copies received",
    params: ["windowDays"],
    hintFr: "Copies de vos prompts par les autres (vos propres copies sont exclues).",
    hintEn: "Copies of your prompts by others (your own copies are excluded).",
  },
  {
    key: "favorites_received",
    fr: "Favoris reçus",
    en: "Favorites received",
    unitFr: "favoris reçus",
    unitEn: "favorites received",
    params: ["windowDays"],
    hintFr: "Ajouts en favori de vos prompts par les autres.",
    hintEn: "Times others added your prompts to their favorites.",
  },
  {
    key: "top3_prompts",
    fr: "Prompts entrés dans le Top 3",
    en: "Prompts that reached the Top 3",
    unitFr: "prompts au Top 3",
    unitEn: "Top 3 prompts",
    params: ["windowDays"],
    hintFr: "Prompts différents ayant atteint le podium.",
    hintEn: "Distinct prompts that reached the podium.",
  },
  {
    key: "active_days",
    fr: "Jours d'activité",
    en: "Active days",
    unitFr: "jours d'activité",
    unitEn: "active days",
    params: ["windowDays"],
    hintFr: "Jours distincts avec au moins une action (publication, avis, commentaire, copie…).",
    hintEn: "Distinct days with at least one action (publish, review, comment, copy…).",
  },
  {
    key: "category_prompts",
    fr: "Prompts publiés dans une catégorie",
    en: "Published prompts in a category",
    unitFr: "prompts dans la catégorie",
    unitEn: "prompts in the category",
    params: ["categoryId", "windowDays"],
    required: ["categoryId"],
    hintFr: "Prompts publiés dans la catégorie choisie.",
    hintEn: "Published prompts in the chosen category.",
  },
  {
    key: "challenge_participations",
    fr: "Participations aux défis",
    en: "Challenge entries",
    unitFr: "défis relevés",
    unitEn: "challenges entered",
    params: ["challengeId"],
    hintFr: "Défis différents auxquels un prompt publié a été rattaché (ou un défi précis).",
    hintEn: "Distinct challenges a published prompt was attached to (or one specific challenge).",
  },
  {
    key: "best_launch_copies",
    fr: "Copies d'un prompt dès son lancement",
    en: "Copies of a prompt right after launch",
    unitFr: "copies au lancement",
    unitEn: "launch copies",
    params: ["days"],
    hintFr: "Meilleur score d'un seul prompt : copies par les autres dans les N jours suivant sa publication.",
    hintEn: "Best single prompt: copies by others within N days of publication.",
  },
];

export const METRIC_MAP: Record<MetricKey, MetricInfo> = Object.fromEntries(METRICS.map((m) => [m.key, m])) as Record<
  MetricKey,
  MetricInfo
>;

export const OPERATOR_LABELS: Record<Operator, { fr: string; en: string; symbol: string }> = {
  gte: { fr: "supérieur ou égal à", en: "greater than or equal to", symbol: "≥" },
  gt: { fr: "supérieur à", en: "greater than", symbol: ">" },
  eq: { fr: "égal à", en: "equal to", symbol: "=" },
  lt: { fr: "inférieur à", en: "less than", symbol: "<" },
  between: { fr: "entre", en: "between", symbol: "↔" },
  at_least_once: { fr: "au moins une fois", en: "at least once", symbol: "≥ 1" },
};

export const PARAM_LABELS: Record<ParamKey, { fr: string; en: string }> = {
  categoryId: { fr: "Catégorie", en: "Category" },
  challengeId: { fr: "Défi", en: "Challenge" },
  windowDays: { fr: "Sur les N derniers jours", en: "Over the last N days" },
  minRating: { fr: "Note minimum", en: "Minimum rating" },
  minReviews: { fr: "Avis minimum", en: "Minimum reviews" },
  days: { fr: "Jours après publication", en: "Days after publication" },
};

export const PARAM_DEFAULTS: Partial<Record<ParamKey, number>> = { minRating: 4, minReviews: 3, days: 7 };

// ---------------------------------------------------------------------------
// Badge vocabulary
// ---------------------------------------------------------------------------

export const RARITIES = ["common", "rare", "epic", "legendary"] as const;
export type Rarity = (typeof RARITIES)[number];
export const RARITY_META: Record<Rarity, { fr: string; en: string; color: string }> = {
  common: { fr: "Commun", en: "Common", color: "#7C8B96" },
  rare: { fr: "Rare", en: "Rare", color: "#2B7FB8" },
  epic: { fr: "Épique", en: "Epic", color: "#9B5DE5" },
  legendary: { fr: "Légendaire", en: "Legendary", color: "#E0A800" },
};

export const BADGE_CATEGORIES = ["contribution", "popularity", "collaboration", "quality", "ranking", "event"] as const;
export type BadgeCategory = (typeof BADGE_CATEGORIES)[number];
export const BADGE_CATEGORY_LABELS: Record<BadgeCategory, { fr: string; en: string }> = {
  contribution: { fr: "Contribution", en: "Contribution" },
  popularity: { fr: "Popularité", en: "Popularity" },
  collaboration: { fr: "Collaboration", en: "Collaboration" },
  quality: { fr: "Qualité", en: "Quality" },
  ranking: { fr: "Classement", en: "Ranking" },
  event: { fr: "Événement", en: "Event" },
};

export const BADGE_STATUSES = ["draft", "active", "suspended", "archived"] as const;
export type BadgeStatus = (typeof BADGE_STATUSES)[number];
export const BADGE_STATUS_LABELS: Record<BadgeStatus, { fr: string; en: string }> = {
  draft: { fr: "Brouillon", en: "Draft" },
  active: { fr: "Actif", en: "Active" },
  suspended: { fr: "Suspendu", en: "Suspended" },
  archived: { fr: "Archivé", en: "Archived" },
};

export const SHAPES = ["circle", "hexagon", "shield", "medal"] as const;
export type BadgeShape = (typeof SHAPES)[number];
export const BADGE_STYLES = ["solid", "soft", "outline"] as const;
export type BadgeStyle = (typeof BADGE_STYLES)[number];

export interface BadgeDesign {
  shape: BadgeShape;
  primaryColor: string;
  secondaryColor: string;
  style: BadgeStyle;
  iconType: "icon" | "emoji" | "image";
  iconValue: string;
  /** Only set for iconType "image"; served by /api/badge-image/[id]. */
  imageUrl?: string | null;
  showMascot: boolean;
}

export const DEFAULT_DESIGN: BadgeDesign = {
  shape: "circle",
  primaryColor: "#EB6739",
  secondaryColor: "#FED7AA",
  style: "solid",
  iconType: "icon",
  iconValue: "Award",
  imageUrl: null,
  showMascot: false,
};

/** A badge as seen by members (catalog + personal state). */
export interface PublicBadge {
  id: string;
  key: string;
  name: string;
  description: string;
  message: string;
  rarity: Rarity;
  category: BadgeCategory;
  status: BadgeStatus;
  startsAt: string | null;
  endsAt: string | null;
  repeatable: boolean;
  repeatPeriod: "none" | "weekly" | "monthly";
  temporary: boolean;
  design: BadgeDesign;
  earned: boolean;
  earnedAt: string | null;
  earnedCount: number;
  /** 0..1 */
  progress: number;
  progressLabel: string | null;
  /** Share of members who own it (0..1). */
  ownership: number;
  holders: number;
  /** Plain-language criteria. */
  criteria: string[];
}

/** A badge as seen in the Studio (administrators). */
export interface StudioBadge {
  id: string;
  key: string;
  name: string;
  nameEn: string;
  description: string;
  descriptionEn: string;
  message: string;
  messageEn: string;
  rarity: Rarity;
  category: BadgeCategory;
  status: BadgeStatus;
  startsAt: string | null;
  endsAt: string | null;
  visibleOnProfile: boolean;
  repeatable: boolean;
  repeatPeriod: "none" | "weekly" | "monthly";
  temporary: boolean;
  ruleVersion: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  tree: RuleGroup;
  design: BadgeDesign;
  holders: number;
  awards: number;
  lastAwardedAt: string | null;
  criteria: string[];
}

export interface StudioChallenge {
  id: string;
  title: string;
  description: string;
  categoryId: string | null;
  categoryName: string | null;
  startsAt: string;
  endsAt: string;
  status: "active" | "archived";
  participants: number;
  prompts: number;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

let idCounter = 0;
export function newNodeId(): string {
  idCounter += 1;
  return `n${Date.now().toString(36)}${idCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function emptyTree(): RuleGroup {
  return {
    type: "group",
    id: newNodeId(),
    op: "AND",
    children: [{ type: "condition", id: newNodeId(), metric: "prompts_published", operator: "gte", value: 1, params: {} }],
  };
}

function num(v: unknown): number | null {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

/**
 * Parse an untrusted JSON value into a well-formed rule tree.
 * Returns errors (blocking) — the tree is never trusted as-is.
 */
export function parseRuleTree(input: unknown, lang: Lang = "fr"): { tree: RuleGroup | null; errors: string[] } {
  const errors: string[] = [];
  const t = (fr: string, en: string) => (lang === "fr" ? fr : en);
  let count = 0;

  function walk(node: unknown, depth: number): RuleNode | null {
    if (!node || typeof node !== "object") {
      errors.push(t("Élément de règle invalide.", "Invalid rule element."));
      return null;
    }
    const n = node as Record<string, unknown>;
    const id = typeof n.id === "string" && n.id.length <= 64 ? n.id : newNodeId();
    if (n.type === "group") {
      if (depth > MAX_DEPTH) {
        errors.push(t(`Pas plus de ${MAX_DEPTH} niveaux de groupes.`, `No more than ${MAX_DEPTH} group levels.`));
        return null;
      }
      const op = n.op === "OR" ? "OR" : "AND";
      const rawChildren = Array.isArray(n.children) ? n.children : [];
      const children = rawChildren.map((c) => walk(c, depth + 1)).filter((c): c is RuleNode => c !== null);
      if (children.length === 0) errors.push(t("Un groupe ne peut pas être vide.", "A group cannot be empty."));
      return { type: "group", id, op, children };
    }
    if (n.type === "condition") {
      count += 1;
      const metric = n.metric as MetricKey;
      if (!METRIC_KEYS.includes(metric)) {
        errors.push(t("Indicateur inconnu.", "Unknown metric."));
        return null;
      }
      const operator = n.operator as Operator;
      if (!OPERATORS.includes(operator)) {
        errors.push(t("Opérateur inconnu.", "Unknown operator."));
        return null;
      }
      const value = num(n.value) ?? (operator === "at_least_once" ? 1 : null);
      if (value === null || value < 0) {
        errors.push(t(`Valeur invalide pour « ${METRIC_MAP[metric].fr} ».`, `Invalid value for "${METRIC_MAP[metric].en}".`));
        return null;
      }
      let value2: number | null = null;
      if (operator === "between") {
        value2 = num(n.value2);
        if (value2 === null || value2 < 0) {
          errors.push(t("« Entre » demande deux valeurs.", "\"Between\" needs two values."));
          return null;
        }
      }
      const info = METRIC_MAP[metric];
      const rawParams = (n.params && typeof n.params === "object" ? n.params : {}) as Record<string, unknown>;
      const params: ConditionParams = {};
      for (const key of info.params) {
        const v = rawParams[key];
        if (key === "categoryId" || key === "challengeId") {
          if (typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v)) params[key] = v;
        } else {
          const nv = num(v);
          if (nv !== null && nv > 0) params[key] = Math.min(nv, key === "minRating" ? 5 : 3650);
        }
      }
      for (const req of info.required ?? []) {
        if (!params[req]) errors.push(t(`« ${info.fr} » : ${PARAM_LABELS[req].fr.toLowerCase()} obligatoire.`, `"${info.en}": ${PARAM_LABELS[req].en.toLowerCase()} required.`));
      }
      return { type: "condition", id, metric, operator, value, value2, params };
    }
    errors.push(t("Élément de règle inconnu.", "Unknown rule element."));
    return null;
  }

  const root = walk(input, 1);
  if (count > MAX_CONDITIONS) errors.push(t(`Pas plus de ${MAX_CONDITIONS} conditions.`, `No more than ${MAX_CONDITIONS} conditions.`));
  if (count === 0) errors.push(t("Ajoutez au moins une condition.", "Add at least one condition."));
  if (!root || root.type !== "group") return { tree: null, errors: errors.length ? errors : ["Invalid rule."] };
  return { tree: root, errors };
}

export function listConditions(tree: RuleNode, path = ""): Array<RuleCondition & { groupPath: string }> {
  if (tree.type === "condition") return [{ ...tree, groupPath: path }];
  return tree.children.flatMap((c, i) => listConditions(c, path ? `${path}.${i}` : `${i}`));
}

/** Stable cache key of a metric computation. */
export function metricKeyOf(c: RuleCondition): string {
  const p = c.params ?? {};
  const keys = (Object.keys(p) as ParamKey[]).sort();
  return `${c.metric}|${keys.map((k) => `${k}=${p[k]}`).join("&")}`;
}

// ---------------------------------------------------------------------------
// Evaluation (pure)
// ---------------------------------------------------------------------------

export function conditionMet(x: number, c: RuleCondition): boolean {
  switch (c.operator) {
    case "gte":
      return x >= c.value;
    case "gt":
      return x > c.value;
    case "eq":
      return x === c.value;
    case "lt":
      return x < c.value;
    case "between":
      return x >= c.value && x <= (c.value2 ?? c.value);
    case "at_least_once":
      return x >= 1;
  }
}

/** How close a value is to meeting a condition (0..1). */
export function conditionProgress(x: number, c: RuleCondition): number {
  if (conditionMet(x, c)) return 1;
  switch (c.operator) {
    case "gte":
    case "eq":
      return c.value > 0 && x < c.value ? Math.max(0, x / c.value) : 0;
    case "gt":
      return Math.max(0, x / (c.value + (METRIC_MAP[c.metric].decimals ? 0.01 : 1)));
    case "between":
      return x < c.value && c.value > 0 ? Math.max(0, x / c.value) : 0;
    case "at_least_once":
      return 0;
    case "lt":
      return 0;
  }
}

export function evaluateTree(tree: RuleNode, values: Record<string, number>): { met: boolean; progress: number } {
  if (tree.type === "condition") {
    const x = values[tree.id] ?? 0;
    return { met: conditionMet(x, tree), progress: conditionProgress(x, tree) };
  }
  const results = tree.children.map((c) => evaluateTree(c, values));
  if (results.length === 0) return { met: false, progress: 0 };
  if (tree.op === "AND") {
    return {
      met: results.every((r) => r.met),
      progress: results.reduce((s, r) => s + r.progress, 0) / results.length,
    };
  }
  return { met: results.some((r) => r.met), progress: Math.max(...results.map((r) => r.progress)) };
}

/** Target used in "7 / 10" progress labels. */
export function conditionTarget(c: RuleCondition): number {
  if (c.operator === "gt") return c.value + (METRIC_MAP[c.metric].decimals ? 0.01 : 1);
  if (c.operator === "at_least_once") return 1;
  return c.value;
}

/** "7 / 10 prompts publiés" for the most advanced unmet condition. */
export function progressLabel(tree: RuleNode, values: Record<string, number>, lang: Lang): string | null {
  const conds = listConditions(tree).filter((c) => c.operator !== "lt");
  if (conds.length === 0) return null;
  const unmet = conds.filter((c) => !conditionMet(values[c.id] ?? 0, c));
  const pool = unmet.length ? unmet : conds;
  const best = pool.reduce((a, b) =>
    conditionProgress(values[b.id] ?? 0, b) > conditionProgress(values[a.id] ?? 0, a) ? b : a,
  );
  const info = METRIC_MAP[best.metric];
  const x = values[best.id] ?? 0;
  const fmt = (n: number) => (info.decimals ? n.toFixed(1) : String(Math.round(n)));
  const target = conditionTarget(best);
  return `${fmt(Math.min(x, target))} / ${fmt(target)} ${lang === "fr" ? info.unitFr : info.unitEn}`;
}

// ---------------------------------------------------------------------------
// Plain-language description
// ---------------------------------------------------------------------------

export interface NameLookup {
  categories?: Record<string, string>;
  challenges?: Record<string, string>;
}

export function describeCondition(c: RuleCondition, lang: Lang, names: NameLookup = {}): string {
  const info = METRIC_MAP[c.metric];
  const label = lang === "fr" ? info.fr : info.en;
  const fmt = (n: number) => (info.decimals ? n.toFixed(1) : String(n));
  let cmp: string;
  if (c.operator === "at_least_once") cmp = lang === "fr" ? "au moins une fois" : "at least once";
  else if (c.operator === "between")
    cmp = lang === "fr" ? `entre ${fmt(c.value)} et ${fmt(c.value2 ?? c.value)}` : `between ${fmt(c.value)} and ${fmt(c.value2 ?? c.value)}`;
  else cmp = `${OPERATOR_LABELS[c.operator].symbol} ${fmt(c.value)}`;
  const extras: string[] = [];
  const p = c.params ?? {};
  if (p.categoryId) extras.push(`${lang === "fr" ? "catégorie" : "category"} « ${names.categories?.[p.categoryId] ?? "?"} »`);
  if (p.challengeId) extras.push(`${lang === "fr" ? "défi" : "challenge"} « ${names.challenges?.[p.challengeId] ?? "?"} »`);
  if (c.metric === "prompts_min_rating" || c.metric === "avg_rating") {
    if (c.metric === "prompts_min_rating")
      extras.push(`${lang === "fr" ? "note" : "rating"} ≥ ${p.minRating ?? PARAM_DEFAULTS.minRating}`);
    extras.push(`${p.minReviews ?? PARAM_DEFAULTS.minReviews} ${lang === "fr" ? "avis min." : "reviews min."}`);
  }
  if (c.metric === "best_launch_copies") extras.push(`${p.days ?? PARAM_DEFAULTS.days} ${lang === "fr" ? "jours" : "days"}`);
  if (p.windowDays) extras.push(lang === "fr" ? `sur ${p.windowDays} jours` : `over ${p.windowDays} days`);
  return `${label} ${cmp}${extras.length ? ` (${extras.join(", ")})` : ""}`;
}

export function describeTree(tree: RuleNode, lang: Lang, names: NameLookup = {}): string[] {
  if (tree.type === "condition") return [describeCondition(tree, lang, names)];
  if (tree.children.length === 1) return describeTree(tree.children[0], lang, names);
  const joiner = tree.op === "AND" ? (lang === "fr" ? " ET " : " AND ") : lang === "fr" ? " OU " : " OR ";
  if (tree.op === "AND") {
    return tree.children.flatMap((c) =>
      c.type === "group" ? [`(${describeTree(c, lang, names).join(c.op === "AND" ? joiner : lang === "fr" ? " OU " : " OR ")})`] : describeTree(c, lang, names),
    );
  }
  return [tree.children.map((c) => describeTree(c, lang, names).join(lang === "fr" ? " et " : " and ")).join(joiner)];
}

// ---------------------------------------------------------------------------
// Static analysis (warnings shown by "Tester les critères")
// ---------------------------------------------------------------------------

export function analyzeTree(tree: RuleGroup, lang: Lang): string[] {
  const issues: string[] = [];
  const t = (fr: string, en: string) => (lang === "fr" ? fr : en);
  for (const c of listConditions(tree)) {
    const info = METRIC_MAP[c.metric];
    const name = lang === "fr" ? info.fr : info.en;
    if (c.operator === "between" && (c.value2 ?? 0) < c.value)
      issues.push(t(`« ${name} » : le minimum est supérieur au maximum.`, `"${name}": the minimum is greater than the maximum.`));
    if (info.max !== undefined && (c.value > info.max || (c.value2 ?? 0) > info.max))
      issues.push(t(`« ${name} » : une valeur supérieure à ${info.max} est impossible.`, `"${name}": a value above ${info.max} is impossible.`));
    if (info.max !== undefined && c.operator === "gt" && c.value >= info.max)
      issues.push(t(`« ${name} » : impossible d'être strictement au-dessus de ${info.max}.`, `"${name}": cannot be strictly above ${info.max}.`));
    if (c.operator === "lt" && c.value <= 0)
      issues.push(t(`« ${name} » : « inférieur à 0 » ne peut jamais être vrai.`, `"${name}": "less than 0" can never be true.`));
    if (!info.decimals && c.operator === "eq" && !Number.isInteger(c.value))
      issues.push(t(`« ${name} » : un nombre entier est attendu.`, `"${name}": a whole number is expected.`));
  }
  // contradictory intervals inside AND groups
  function walk(g: RuleGroup) {
    if (g.op === "AND") {
      const byMetric = new Map<string, { lo: number; hi: number }>();
      for (const c of g.children) {
        if (c.type !== "condition") continue;
        const k = metricKeyOf(c);
        const cur = byMetric.get(k) ?? { lo: -Infinity, hi: Infinity };
        if (c.operator === "gte") cur.lo = Math.max(cur.lo, c.value);
        if (c.operator === "gt") cur.lo = Math.max(cur.lo, c.value + 1e-9);
        if (c.operator === "at_least_once") cur.lo = Math.max(cur.lo, 1);
        if (c.operator === "lt") cur.hi = Math.min(cur.hi, c.value - 1e-9);
        if (c.operator === "eq") {
          cur.lo = Math.max(cur.lo, c.value);
          cur.hi = Math.min(cur.hi, c.value);
        }
        if (c.operator === "between") {
          cur.lo = Math.max(cur.lo, c.value);
          cur.hi = Math.min(cur.hi, c.value2 ?? c.value);
        }
        byMetric.set(k, cur);
        if (cur.lo > cur.hi) {
          const info = METRIC_MAP[c.metric];
          issues.push(
            t(
              `Conditions contradictoires sur « ${info.fr} » : aucun membre ne peut les remplir en même temps.`,
              `Contradictory conditions on "${info.en}": no member can meet them at the same time.`,
            ),
          );
        }
      }
    }
    g.children.forEach((c) => c.type === "group" && walk(c));
  }
  walk(tree);
  return Array.from(new Set(issues));
}

/** Period key for repeatable badges ('' for one-time badges). */
export function periodKeyFor(period: "none" | "weekly" | "monthly", now = new Date()): string {
  if (period === "monthly") return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  if (period === "weekly") {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const day = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - day);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
    return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
  }
  return "";
}

/** Start of the current period for repeatable badges. */
export function periodStart(period: "none" | "weekly" | "monthly", now = new Date()): Date | null {
  if (period === "monthly") return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  if (period === "weekly") {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const day = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() - (day - 1));
    return d;
  }
  return null;
}
