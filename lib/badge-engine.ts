
import { translate, type MessageKey, type MessageParams } from "@/lib/translations";
import { logger } from '@/lib/logger';
import { verifiedEmails } from '@/lib/auth/verification';
// ---------------------------------------------------------------------------
// Badge Studio — server engine: metrics on real data, evaluation, awarding,
// simulation, catalog bootstrap. Rules are interpreted, never executed.
// ---------------------------------------------------------------------------
import { db } from "@/lib/db";
import { activeWorkspace, scopeKey } from '@/lib/workspace-context';
import { sql, eq, and, inArray, getTableColumns, type SQL } from "drizzle-orm";
import {
  badgeDefinitions,
  badgeDesigns,
  badgeRuleSets,
  badgeRuleConditions,
  badgeRuleVersions,
  badgeAssignments,
  badgeAssignmentHistory,
  badgeEvaluationLogs,
  notifications,
  profiles,
} from "@/db/schema";
import {
  type RuleGroup,
  type RuleCondition,
  type BadgeDesign,
  type PublicBadge,
  type StudioBadge,
  type Rarity,
  type BadgeCategory,
  type BadgeStatus,
  type Lang,
  DEFAULT_DESIGN,
  PARAM_DEFAULTS,
  parseRuleTree,
  listConditions,
  metricKeyOf,
  evaluateTree,
  progressLabel,
  describeTree,
  analyzeTree,
  periodKeyFor,
  periodStart,
  newNodeId,
  type NameLookup,
} from "@/lib/badge-rules";
import { legacyBadgeCopy, sendBadgeEmail, type BadgeCopy } from "@/lib/mail";

export const isDemoEmail = (email: string) => email.toLowerCase().endsWith("@example.com");

// ---------------------------------------------------------------------------
// Loading badges
// ---------------------------------------------------------------------------

export interface LoadedBadge {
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
  startsAt: Date | null;
  endsAt: Date | null;
  visibleOnProfile: boolean;
  repeatable: boolean;
  repeatPeriod: "none" | "weekly" | "monthly";
  temporary: boolean;
  ruleVersion: number;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  tree: RuleGroup;
  design: BadgeDesign;
  hasImage: boolean;
}

function toDate(v: unknown): Date | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function loadBadges(filter?: { ids?: string[]; activeOnly?: boolean }): Promise<LoadedBadge[]> {
  const { id: designId, ...designColumns } = getTableColumns(badgeDesigns);
  const { id: rulesId, ...rulesColumns } = getTableColumns(badgeRuleSets);
  const where: SQL[] = [];
  if (filter?.ids) {
    if (filter.ids.length === 0) return [];
    where.push(inArray(badgeDefinitions.id, filter.ids));
  }
  if (filter?.activeOnly) where.push(eq(badgeDefinitions.status, "active"));
  const rows = await db
    .select({
      def: badgeDefinitions,
      // Drizzle detects missing LEFT JOIN rows from the first selected column.
      // Historical created_at values may legitimately be NULL: use a non-null ID first.
      design: { id: designId, ...designColumns },
      rules: { id: rulesId, ...rulesColumns },
    })
    .from(badgeDefinitions)
    .leftJoin(badgeDesigns, eq(badgeDesigns.badgeId, badgeDefinitions.id))
    .leftJoin(badgeRuleSets, eq(badgeRuleSets.badgeId, badgeDefinitions.id))
    .where(where.length ? and(...where) : undefined);

  return rows.map(({ def, design, rules }) => {
    const parsed = parseRuleTree(rules?.tree ?? null);
    return {
      id: def.id,
      key: def.key,
      name: def.name,
      nameEn: def.nameEn,
      description: def.description,
      descriptionEn: def.descriptionEn,
      message: def.message,
      messageEn: def.messageEn,
      rarity: def.rarity as Rarity,
      category: def.category as BadgeCategory,
      status: def.status as BadgeStatus,
      startsAt: toDate(def.startsAt),
      endsAt: toDate(def.endsAt),
      visibleOnProfile: def.visibleOnProfile,
      repeatable: def.repeatable,
      repeatPeriod: (def.repeatable ? def.repeatPeriod : "none") as "none" | "weekly" | "monthly",
      temporary: def.temporary,
      ruleVersion: def.ruleVersion,
      createdBy: def.createdBy,
      createdAt: toDate(def.createdAt) ?? new Date(),
      updatedAt: toDate(def.updatedAt) ?? new Date(),
      tree: parsed.tree ?? { type: "group", id: "root", op: "AND", children: [] },
      design: design
        ? {
            shape: design.shape as BadgeDesign["shape"],
            primaryColor: design.primaryColor,
            secondaryColor: design.secondaryColor,
            style: design.style as BadgeDesign["style"],
            iconType: design.iconType as BadgeDesign["iconType"],
            iconValue: design.iconValue,
            imageUrl: design.iconType === "image" && design.imageData ? `${activeWorkspace() ? `/api/w/${activeWorkspace()!.slug}` : '/api'}/badge-image/${def.id}?v=${toDate(design.updatedAt)?.getTime() ?? 0}` : null,
            showMascot: design.showMascot,
          }
        : { ...DEFAULT_DESIGN },
      hasImage: !!design?.imageData,
    };
  });
}

export function badgeName(b: Pick<LoadedBadge, "name" | "nameEn">, lang: Lang) {
  return lang === "en" && b.nameEn ? b.nameEn : b.name;
}
export function badgeDescription(b: Pick<LoadedBadge, "description" | "descriptionEn">, lang: Lang) {
  return lang === "en" && b.descriptionEn ? b.descriptionEn : b.description;
}
export function badgeMessage(b: Pick<LoadedBadge, "message" | "messageEn">, lang: Lang) {
  return lang === "en" && b.messageEn ? b.messageEn : b.message;
}

export function isInWindow(b: Pick<LoadedBadge, "startsAt" | "endsAt">, now = new Date()) {
  if (b.startsAt && b.startsAt > now) return false;
  if (b.endsAt && b.endsAt < now) return false;
  return true;
}

export async function getNameLookup(): Promise<NameLookup> {
  const cats = await db.execute<{ id: string; name: string }>(sql`SELECT id, name FROM categories`);
  const chal = await db.execute<{ id: string; title: string }>(sql`SELECT id, title FROM challenges`);
  return {
    categories: Object.fromEntries(cats.rows.map((r) => [r.id, r.name])),
    challenges: Object.fromEntries(chal.rows.map((r) => [r.id, r.title])),
  };
}

// ---------------------------------------------------------------------------
// Metrics — bulk SQL on real data, grouped by member email
// ---------------------------------------------------------------------------

type MetricMap = Map<string, number>;

function emailIn(col: SQL, emails: string[] | null): SQL {
  if (!emails) return sql``;
  if (emails.length === 0) return sql` AND false`;
  return sql` AND ${col} IN (${sql.join(
    emails.map((e) => sql`${e}`),
    sql`, `,
  )})`;
}

function since(col: SQL, d: Date | null): SQL {
  return d ? sql` AND ${col} >= ${d.toISOString()}::timestamptz` : sql``;
}

async function computeMetric(c: RuleCondition, emails: string[] | null, periodFrom: Date | null): Promise<MetricMap> {
  const p = c.params ?? {};
  let from = periodFrom;
  if (p.windowDays) {
    const w = new Date(Date.now() - p.windowDays * 86400000);
    if (!from || w > from) from = w;
  }
  const minReviews = p.minReviews ?? PARAM_DEFAULTS.minReviews ?? 3;
  const minRating = p.minRating ?? PARAM_DEFAULTS.minRating ?? 4;
  const cat = p.categoryId ? sql` AND p.category_id = ${p.categoryId}::uuid` : sql``;
  let q: SQL;

  switch (c.metric) {
    case "prompts_published":
    case "category_prompts":
      q = sql`SELECT p.author_email AS email, count(*)::float AS n FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p
        WHERE p.status = 'published' AND p.visibility='team'${cat}${since(sql`p.published_at`, from)}${emailIn(sql`p.author_email`, emails)}
        GROUP BY 1`;
      break;
    case "prompts_min_rating":
      q = sql`SELECT email, count(*)::float AS n FROM (
          SELECT p.author_email AS email, p.id FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p
          JOIN (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) r ON r.prompt_id = p.id AND r.user_email <> p.author_email
          WHERE p.status = 'published' AND p.visibility='team'${cat}${since(sql`p.published_at`, from)}${emailIn(sql`p.author_email`, emails)}
          GROUP BY p.author_email, p.id
          HAVING count(r.id) >= ${minReviews} AND avg(r.rating) >= ${minRating}
        ) x GROUP BY email`;
      break;
    case "avg_rating":
      q = sql`SELECT p.author_email AS email,
          CASE WHEN count(r.id) >= ${minReviews} THEN round(avg(r.rating)::numeric, 2)::float ELSE 0 END AS n
        FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p JOIN (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) r ON r.prompt_id = p.id AND r.user_email <> p.author_email
        WHERE p.status = 'published' AND p.visibility='team'${since(sql`r.created_at`, from)}${emailIn(sql`p.author_email`, emails)}
        GROUP BY 1`;
      break;
    case "reviews_received":
      q = sql`SELECT p.author_email AS email, count(*)::float AS n
        FROM (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) r JOIN (SELECT * FROM prompts WHERE deleted_at IS NULL) p ON p.id = r.prompt_id
        WHERE p.status = 'published' AND p.visibility='team' AND r.user_email <> p.author_email${since(sql`r.created_at`, from)}${emailIn(sql`p.author_email`, emails)}
        GROUP BY 1`;
      break;
    case "comments_written":
      q = sql`SELECT c.author_email AS email, count(*)::float AS n
        FROM (SELECT * FROM comments WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) c JOIN (SELECT * FROM prompts WHERE deleted_at IS NULL) p ON p.id = c.prompt_id
        WHERE c.author_email <> p.author_email AND char_length(btrim(c.body)) >= 40${since(sql`c.created_at`, from)}${emailIn(sql`c.author_email`, emails)}
        GROUP BY 1`;
      break;
    case "reviews_given":
      q = sql`SELECT r.user_email AS email, count(*)::float AS n
        FROM (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) r JOIN (SELECT * FROM prompts WHERE deleted_at IS NULL) p ON p.id = r.prompt_id
        WHERE r.user_email <> p.author_email${since(sql`r.created_at`, from)}${emailIn(sql`r.user_email`, emails)}
        GROUP BY 1`;
      break;
    case "feedback_given":
      q = sql`SELECT email, count(*)::float AS n FROM (
          SELECT r.user_email AS email FROM (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) r JOIN (SELECT * FROM prompts WHERE deleted_at IS NULL) p ON p.id = r.prompt_id
          WHERE r.user_email <> p.author_email${since(sql`r.created_at`, from)}${emailIn(sql`r.user_email`, emails)}
          UNION ALL
          SELECT c.author_email AS email FROM (SELECT * FROM comments WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) c JOIN (SELECT * FROM prompts WHERE deleted_at IS NULL) p ON p.id = c.prompt_id
          WHERE c.author_email <> p.author_email AND char_length(btrim(c.body)) >= 40${since(sql`c.created_at`, from)}${emailIn(sql`c.author_email`, emails)}
        ) x GROUP BY email`;
      break;
    case "copies_received":
      q = sql`SELECT p.author_email AS email, count(*)::float AS n
        FROM (SELECT * FROM prompt_copies WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) pc JOIN (SELECT * FROM prompts WHERE deleted_at IS NULL) p ON p.id = pc.prompt_id
        WHERE pc.user_email <> p.author_email${since(sql`pc.created_at`, from)}${emailIn(sql`p.author_email`, emails)}
        GROUP BY 1`;
      break;
    case "favorites_received":
      q = sql`SELECT p.author_email AS email, count(*)::float AS n
        FROM (SELECT * FROM favorites WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) f JOIN (SELECT * FROM prompts WHERE deleted_at IS NULL) p ON p.id = f.prompt_id
        WHERE f.user_email <> p.author_email${since(sql`f.created_at`, from)}${emailIn(sql`p.author_email`, emails)}
        GROUP BY 1`;
      break;
    case "top3_prompts":
      q = sql`SELECT p.author_email AS email, count(DISTINCT a.prompt_id)::float AS n
        FROM (SELECT * FROM activities WHERE (prompt_id IS NULL OR prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) AND (type<>'collection' OR collection_id IN (SELECT id FROM collections WHERE deleted_at IS NULL))) a JOIN (SELECT * FROM prompts WHERE deleted_at IS NULL) p ON p.id = a.prompt_id
        WHERE a.type = 'top3'${since(sql`a.created_at`, from)}${emailIn(sql`p.author_email`, emails)}
        GROUP BY 1`;
      break;
    case "active_days":
      q = sql`SELECT a.actor_email AS email, count(DISTINCT (a.created_at AT TIME ZONE 'UTC')::date)::float AS n
        FROM (SELECT * FROM activities WHERE (prompt_id IS NULL OR prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) AND (type<>'collection' OR collection_id IN (SELECT id FROM collections WHERE deleted_at IS NULL))) a WHERE true${since(sql`a.created_at`, from)}${emailIn(sql`a.actor_email`, emails)}
        GROUP BY 1`;
      break;
    case "challenge_participations":
      q = sql`SELECT p.author_email AS email, count(DISTINCT p.challenge_id)::float AS n
        FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p WHERE p.status = 'published' AND p.visibility='team' AND p.challenge_id IS NOT NULL
        ${p.challengeId ? sql`AND p.challenge_id = ${p.challengeId}::uuid` : sql``}${since(sql`p.published_at`, from)}${emailIn(sql`p.author_email`, emails)}
        GROUP BY 1`;
      break;
    case "best_launch_copies": {
      const days = p.days ?? PARAM_DEFAULTS.days ?? 7;
      q = sql`SELECT email, max(n)::float AS n FROM (
          SELECT p.author_email AS email, p.id, count(pc.id) AS n FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p
          JOIN (SELECT * FROM prompt_copies WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) pc ON pc.prompt_id = p.id AND pc.user_email <> p.author_email
            AND pc.created_at <= p.published_at + make_interval(days => ${Math.round(days)}::int)
          WHERE p.status = 'published' AND p.visibility='team' AND p.published_at IS NOT NULL${since(sql`p.published_at`, from)}${emailIn(sql`p.author_email`, emails)}
          GROUP BY p.author_email, p.id
        ) x GROUP BY email`;
      break;
    }
  }
  const res = await db.execute<{ email: string; n: number | string }>(q);
  const map: MetricMap = new Map();
  for (const r of res.rows) map.set(r.email, Number(r.n) || 0);
  return map;
}

/** Computes every condition of every badge for the given members (null = everyone). */
async function computeValues(
  badges: LoadedBadge[],
  emails: string[] | null,
): Promise<Map<string, (email: string) => Record<string, number>>> {
  const cache = new Map<string, Promise<MetricMap>>();
  const out = new Map<string, (email: string) => Record<string, number>>();
  for (const b of badges) {
    const from = periodStart(b.repeatPeriod);
    const conds = listConditions(b.tree);
    const maps = await Promise.all(
      conds.map((c) => {
        const k = `${metricKeyOf(c)}#${from?.toISOString() ?? ""}`;
        if (!cache.has(k)) cache.set(k, computeMetric(c, emails, from));
        return cache.get(k)!;
      }),
    );
    out.set(b.id, (email: string) => Object.fromEntries(conds.map((c, i) => [c.id, maps[i].get(email) ?? 0])));
  }
  return out;
}

/** Every real member known by the hub (demo accounts excluded). */
export async function realMembers(): Promise<string[]> {
  const workspace = activeWorkspace();
  if (workspace) {
    const { getIdentityPool } = await import('@/lib/db');
    const members = await getIdentityPool().query("SELECT u.email FROM organization_memberships m JOIN internal_users u ON u.id=m.user_id WHERE m.organization_id=$1 AND m.status='active'", [workspace.id]);
    return members.rows.map(row => String(row.email));
  }
  const res = await db.execute<{ email: string }>(sql`
    SELECT email FROM profiles
    UNION SELECT author_email FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) prompts
    UNION SELECT user_email FROM (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) reviews
    UNION SELECT author_email FROM (SELECT * FROM comments WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) comments
  `);
  return res.rows.map((r) => r.email).filter((e) => e && !isDemoEmail(e));
}

// ---------------------------------------------------------------------------
// Announce
// ---------------------------------------------------------------------------

function emojiFor(b: LoadedBadge): string {
  if (b.design.iconType === "emoji" && b.design.iconValue) return b.design.iconValue;
  return legacyBadgeCopy(b.key, "fr")?.emoji ?? "🏅";
}

function mailCopy(b: LoadedBadge, lang: Lang): BadgeCopy {
  const legacy = legacyBadgeCopy(b.key, lang);
  return {
    emoji: emojiFor(b),
    label: badgeName(b, lang),
    description: badgeDescription(b, lang),
    message:
      badgeMessage(b, lang) ||
      (translate(lang, "badge.engine.your.contribution.was.just.rewarded.thanks.for.bringing")),
    next:
      legacy?.next ??
      (translate(lang, "badge.engine.discover.the.next.badges.to.unlock.in.your")),
    cta: translate(lang, "AxlyApp.see.my.badges"),
  };
}

async function announce(email: string, b: LoadedBadge, opts: { lang: Lang; promptId?: string | null; skipEmail?: boolean }) {
  const copy = mailCopy(b, opts.lang);
  await db.insert(notifications).values({
    userEmail: email,
    type: "badge",
    title: translate(opts.lang, "badge.engine.new.badge", { emoji: copy.emoji, label: copy.label }),
    body: copy.message,
    promptId: b.key === "first_prompt" ? (opts.promptId ?? null) : null,
    badgeId: b.id,
  });
  if (opts.skipEmail || isDemoEmail(email)) return;
  const [profile] = await db.select({ name: profiles.name }).from(profiles).where(eq(profiles.email, email)).limit(1);
  await sendBadgeEmail({ to: email, name: profile?.name ?? email.split("@")[0], badgeKey: b.key, lang: opts.lang, copy });
}

// ---------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------

export interface EvaluateOptions {
  trigger: string;
  lang?: Lang;
  promptId?: string | null;
  /** Badge keys for which no email is sent (Top 3 has its own email). */
  skipEmailKeys?: string[];
  badgeIds?: string[];
  /** Recompute mode: revoke automatic awards that no longer qualify. */
  revokeUnmet?: boolean;
}

/**
 * Evaluates active badges for the given members (null = all real members).
 * Idempotent: the unique (badge, member, period) index guarantees a badge is
 * awarded once (or once per period when repeatable). Returns new keys per member.
 */
export async function evaluateUsers(emails: string[] | null, opts: EvaluateOptions): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>();
  const now = new Date();
  const candidates = (emails ?? (await realMembers())).filter((e) => !isDemoEmail(e));
  // Badges are public recognition: unconfirmed addresses do not earn them (lib/auth/verification.ts).
  const allowed = await verifiedEmails(candidates);
  const users = candidates.filter((e) => allowed.has(e.toLowerCase()));
  if (users.length === 0) return result;

  const badges = (await loadBadges({ ids: opts.badgeIds, activeOnly: true })).filter(
    (b) => isInWindow(b, now) && listConditions(b.tree).length > 0,
  );
  if (badges.length === 0) return result;

  const values = await computeValues(badges, emails ? users : null);
  const existing = await db
    .select()
    .from(badgeAssignments)
    .where(
      and(
        inArray(
          badgeAssignments.badgeId,
          badges.map((b) => b.id),
        ),
        emails ? inArray(badgeAssignments.userEmail, users) : undefined,
      ),
    );
  const byKey = new Map(existing.map((a) => [`${a.badgeId}|${a.userEmail}|${a.periodKey}`, a]));
  let awarded = 0;
  let revoked = 0;

  for (const b of badges) {
    const period = periodKeyFor(b.repeatPeriod, now);
    const getValues = values.get(b.id)!;
    for (const email of users) {
      const v = getValues(email);
      const { met } = evaluateTree(b.tree, v);
      const current = byKey.get(`${b.id}|${email}|${period}`);

      if (current) {
        if (current.status === "active" && !met && current.source === "auto" && (b.temporary || opts.revokeUnmet)) {
          await db
            .update(badgeAssignments)
            .set({
              status: "revoked",
              revokedAt: now,
              revokedBy: "system",
              revokeReason: b.temporary ? "Critères plus remplis (badge temporaire)" : "Recalcul après modification des règles",
            })
            .where(eq(badgeAssignments.id, current.id));
          await db.insert(badgeAssignmentHistory).values({
            assignmentId: current.id,
            badgeId: b.id,
            userEmail: email,
            action: "recomputed_revoked",
            actor: "system",
            reason: b.temporary ? "Badge temporaire : critères plus remplis" : "Recalcul des règles",
          });
          revoked += 1;
        } else if (current.status === "revoked" && met && current.revokedBy === "system" && current.source === "auto") {
          // only automatic revocations are lifted automatically — manual ones stay
          await db
            .update(badgeAssignments)
            .set({ status: "active", revokedAt: null, revokedBy: null, revokeReason: null, evidence: v, ruleVersion: b.ruleVersion })
            .where(eq(badgeAssignments.id, current.id));
          await db.insert(badgeAssignmentHistory).values({
            assignmentId: current.id,
            badgeId: b.id,
            userEmail: email,
            action: "restored",
            actor: "system",
            reason: "Critères à nouveau remplis",
          });
        }
        continue;
      }
      if (!met) continue;

      const inserted = await db
        .insert(badgeAssignments)
        .values({
          badgeId: b.id,
          userEmail: email,
          periodKey: period,
          source: "auto",
          reason: describeTree(b.tree, "fr").join(" ; "),
          evidence: v,
          ruleVersion: b.ruleVersion,
        })
        .onConflictDoNothing()
        .returning({ id: badgeAssignments.id });
      if (inserted.length === 0) continue;
      awarded += 1;
      await db.insert(badgeAssignmentHistory).values({
        assignmentId: inserted[0].id,
        badgeId: b.id,
        userEmail: email,
        action: "awarded_auto",
        actor: "system",
        reason: `Déclencheur : ${opts.trigger}`,
      });
      result.set(email, [...(result.get(email) ?? []), b.key]);
      await announce(email, b, {
        lang: opts.lang ?? "fr",
        promptId: opts.promptId,
        skipEmail: opts.skipEmailKeys?.includes(b.key),
      });
    }
  }

  if (awarded || revoked || opts.trigger === "periodic" || opts.trigger === "recompute") {
    await db.insert(badgeEvaluationLogs).values({
      trigger: opts.trigger,
      userEmail: emails && users.length === 1 ? users[0] : null,
      result: "ok",
      details: { users: users.length, badges: badges.length, awarded, revoked },
    });
  }
  return result;
}

const PERIODIC_MS = 6 * 3600_000;
const periodicRunning = new Set<string>();

/** Opportunistic background recompute, at most every 6 hours. */
export async function maybeRunPeriodicEvaluation(): Promise<void> {
  const key = scopeKey();
  if (periodicRunning.has(key)) return;
  periodicRunning.add(key);
  try {
    const last = await db.execute<{ at: string | null }>(
      sql`SELECT max(created_at)::text AS at FROM badge_evaluation_logs WHERE trigger = 'periodic'`,
    );
    const at = toDate(last.rows[0]?.at);
    if (at && Date.now() - at.getTime() < PERIODIC_MS) return;
    await evaluateUsers(null, { trigger: "periodic" });
  } catch (e) {
    logger.error("badges.periodic_evaluation_failed", { error: e });
  } finally {
    periodicRunning.delete(key);
  }
}

// ---------------------------------------------------------------------------
// Simulation ("Tester les critères") — never awards anything
// ---------------------------------------------------------------------------

export interface SimulationResult {
  eligible: number;
  total: number;
  sample: Array<{ email: string; name: string; progress: number }>;
  close: Array<{ email: string; name: string; progress: number; label: string | null }>;
  issues: string[];
  errors: string[];
  criteria: string[];
  user?: { email: string; name: string; met: boolean; progress: number; label: string | null; values: Array<{ label: string; value: number }> };
}

export async function simulateRule(input: {
  tree: unknown;
  lang: Lang;
  repeatPeriod?: "none" | "weekly" | "monthly";
  startsAt?: string | null;
  endsAt?: string | null;
  userEmail?: string | null;
}): Promise<SimulationResult> {
  const { lang } = input;
  const t = (key: MessageKey, params?: MessageParams) => translate(lang, key, params);
  const parsed = parseRuleTree(input.tree, lang);
  const empty: SimulationResult = { eligible: 0, total: 0, sample: [], close: [], issues: [], errors: parsed.errors, criteria: [] };
  if (!parsed.tree || parsed.errors.length) return empty;
  const tree = parsed.tree;
  const issues = analyzeTree(tree, lang);
  const names = await getNameLookup();

  for (const c of listConditions(tree)) {
    if (c.params?.categoryId && !names.categories?.[c.params.categoryId])
      issues.push(t("badge.engine.a.condition.targets.a.category.that.no.longer"));
    if (c.params?.challengeId && !names.challenges?.[c.params.challengeId])
      issues.push(t("badge.engine.a.condition.targets.a.challenge.that.no.longer"));
  }
  const s = toDate(input.startsAt);
  const e = toDate(input.endsAt);
  if (s && e && e < s) issues.push(t("badge.engine.the.end.date.is.before.the.start.date"));
  if (e && e < new Date()) issues.push(t("badge.engine.the.end.date.has.passed.the.badge.will"));

  const fake: LoadedBadge = {
    id: "simulation",
    key: "simulation",
    name: "",
    nameEn: "",
    description: "",
    descriptionEn: "",
    message: "",
    messageEn: "",
    rarity: "common",
    category: "contribution",
    status: "active",
    startsAt: null,
    endsAt: null,
    visibleOnProfile: true,
    repeatable: !!input.repeatPeriod && input.repeatPeriod !== "none",
    repeatPeriod: input.repeatPeriod ?? "none",
    temporary: false,
    ruleVersion: 1,
    createdBy: "",
    createdAt: new Date(),
    updatedAt: new Date(),
    tree,
    design: DEFAULT_DESIGN,
    hasImage: false,
  };
  const members = await realMembers();
  const names2 = await db.execute<{ email: string; name: string }>(sql`SELECT email, name FROM profiles`);
  const nameOf = new Map(names2.rows.map((r) => [r.email, r.name]));
  const values = (await computeValues([fake], null)).get("simulation")!;

  const evaluated = members.map((email) => {
    const v = values(email);
    const r = evaluateTree(tree, v);
    return { email, name: nameOf.get(email) ?? email.split("@")[0], ...r, label: progressLabel(tree, v, lang) };
  });
  const eligible = evaluated.filter((r) => r.met);
  if (members.length > 0 && eligible.length === 0)
    issues.push(t("badge.engine.no.member.meets.these.criteria.today"));
  if (members.length > 1 && eligible.length === members.length)
    issues.push(t("badge.engine.every.member.already.meets.these.criteria.everyone.would"));

  let user: SimulationResult["user"];
  if (input.userEmail) {
    const v = (await computeValues([fake], [input.userEmail])).get("simulation")!(input.userEmail);
    const r = evaluateTree(tree, v);
    user = {
      email: input.userEmail,
      name: nameOf.get(input.userEmail) ?? input.userEmail,
      met: r.met,
      progress: r.progress,
      label: progressLabel(tree, v, lang),
      values: listConditions(tree).map((c) => ({ label: describeTree(c, lang, names)[0], value: v[c.id] ?? 0 })),
    };
  }

  return {
    eligible: eligible.length,
    total: members.length,
    sample: eligible.slice(0, 8).map((r) => ({ email: r.email, name: r.name, progress: r.progress })),
    close: evaluated
      .filter((r) => !r.met && r.progress >= 0.6)
      .sort((a, b) => b.progress - a.progress)
      .slice(0, 8)
      .map((r) => ({ email: r.email, name: r.name, progress: r.progress, label: r.label })),
    issues: Array.from(new Set(issues)),
    errors: [],
    criteria: describeTree(tree, lang, names),
  };
}

// ---------------------------------------------------------------------------
// Member-facing catalog with progress
// ---------------------------------------------------------------------------

export async function getMemberCatalog(email: string, lang: Lang): Promise<PublicBadge[]> {
  const all = await loadBadges();
  const mine = await db
    .select()
    .from(badgeAssignments)
    .where(and(eq(badgeAssignments.userEmail, email), eq(badgeAssignments.status, "active")));
  const mineBy = new Map<string, { at: Date; count: number }>();
  for (const a of mine) {
    const cur = mineBy.get(a.badgeId);
    const at = toDate(a.awardedAt) ?? new Date();
    mineBy.set(a.badgeId, { at: cur && cur.at > at ? cur.at : at, count: (cur?.count ?? 0) + 1 });
  }
  // Visible: active badges + any other badge the member already holds (never drafts)
  const visible = all.filter((b) => b.status === "active" || (mineBy.has(b.id) && b.status !== "draft"));
  const holdersRes = await db.execute<{ badge_id: string; n: number }>(sql`
    SELECT badge_id, count(DISTINCT user_email)::int AS n FROM badge_assignments WHERE status = 'active' GROUP BY 1
  `);
  const holders = new Map(holdersRes.rows.map((r) => [r.badge_id, Number(r.n)]));
  const memberCount = Math.max(1, (await realMembers()).length);
  const evaluable = visible.filter((b) => b.status === "active");
  const values = await computeValues(evaluable, [email]);
  const names = await getNameLookup();

  return visible.map((b) => {
    const own = mineBy.get(b.id);
    const getV = values.get(b.id);
    const v = getV ? getV(email) : {};
    const evalResult = getV ? evaluateTree(b.tree, v) : { met: false, progress: 0 };
    const earned = !!own && (!b.repeatable || own.count > 0);
    return {
      id: b.id,
      key: b.key,
      name: badgeName(b, lang),
      description: badgeDescription(b, lang),
      message: badgeMessage(b, lang),
      rarity: b.rarity,
      category: b.category,
      status: b.status,
      startsAt: b.startsAt?.toISOString() ?? null,
      endsAt: b.endsAt?.toISOString() ?? null,
      repeatable: b.repeatable,
      repeatPeriod: b.repeatPeriod,
      temporary: b.temporary,
      design: b.design,
      earned,
      earnedAt: own?.at.toISOString() ?? null,
      earnedCount: own?.count ?? 0,
      progress: earned && !b.repeatable ? 1 : evalResult.progress,
      progressLabel: getV ? progressLabel(b.tree, v, lang) : null,
      ownership: Math.min(1, (holders.get(b.id) ?? 0) / memberCount),
      holders: holders.get(b.id) ?? 0,
      criteria: describeTree(b.tree, lang, names),
    };
  });
}

/** Active badge keys of a member (public profile: visibleOnProfile only). */
export async function getMemberBadgeKeys(email: string, opts?: { publicOnly?: boolean }): Promise<string[]> {
  const res = await db.execute<{ key: string }>(sql`
    SELECT DISTINCT d.key FROM badge_assignments a JOIN badge_definitions d ON d.id = a.badge_id
    WHERE a.user_email = ${email} AND a.status = 'active' AND d.status <> 'draft'
    ${opts?.publicOnly ? sql`AND d.visible_on_profile = true` : sql``}
  `);
  return res.rows.map((r) => r.key);
}

// ---------------------------------------------------------------------------
// Studio views
// ---------------------------------------------------------------------------

export async function loadStudioBadges(ids?: string[]): Promise<StudioBadge[]> {
  const badges = await loadBadges(ids ? { ids } : undefined);
  const stats = await db.execute<{ badge_id: string; holders: number; awards: number; last_at: string | null }>(sql`
    SELECT badge_id, count(DISTINCT user_email)::int AS holders, count(*)::int AS awards, max(awarded_at)::text AS last_at
    FROM badge_assignments WHERE status = 'active' GROUP BY 1
  `);
  const byId = new Map(stats.rows.map((r) => [r.badge_id, r]));
  const names = await getNameLookup();
  return badges
    .map((b) => {
      const s = byId.get(b.id);
      return {
        id: b.id,
        key: b.key,
        name: b.name,
        nameEn: b.nameEn,
        description: b.description,
        descriptionEn: b.descriptionEn,
        message: b.message,
        messageEn: b.messageEn,
        rarity: b.rarity,
        category: b.category,
        status: b.status,
        startsAt: b.startsAt?.toISOString() ?? null,
        endsAt: b.endsAt?.toISOString() ?? null,
        visibleOnProfile: b.visibleOnProfile,
        repeatable: b.repeatable,
        repeatPeriod: b.repeatPeriod,
        temporary: b.temporary,
        ruleVersion: b.ruleVersion,
        createdBy: b.createdBy,
        createdAt: b.createdAt.toISOString(),
        updatedAt: b.updatedAt.toISOString(),
        tree: b.tree,
        design: b.design,
        holders: Number(s?.holders ?? 0),
        awards: Number(s?.awards ?? 0),
        lastAwardedAt: toDate(s?.last_at)?.toISOString() ?? null,
        criteria: describeTree(b.tree, "fr", names),
      };
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Members who are close (≥ 60 %) to an active badge they don't have yet. */
export async function nearlyUnlocked(lang: Lang, limit = 12) {
  const badges = (await loadBadges({ activeOnly: true })).filter((b) => isInWindow(b) && listConditions(b.tree).length > 0);
  if (badges.length === 0) return [];
  const members = await realMembers();
  const values = await computeValues(badges, null);
  const owned = await db.execute<{ badge_id: string; user_email: string; period_key: string }>(
    sql`SELECT badge_id, user_email, period_key FROM badge_assignments`,
  );
  const has = new Set(owned.rows.map((r) => `${r.badge_id}|${r.user_email}|${r.period_key}`));
  const nameRes = await db.execute<{ email: string; name: string }>(sql`SELECT email, name FROM profiles`);
  const nameOf = new Map(nameRes.rows.map((r) => [r.email, r.name]));
  const out: Array<{ badgeId: string; badgeName: string; email: string; name: string; progress: number; label: string | null }> = [];
  for (const b of badges) {
    const period = periodKeyFor(b.repeatPeriod);
    const get = values.get(b.id)!;
    for (const email of members) {
      if (has.has(`${b.id}|${email}|${period}`)) continue;
      const v = get(email);
      const r = evaluateTree(b.tree, v);
      if (!r.met && r.progress >= 0.6) {
        out.push({ badgeId: b.id, badgeName: badgeName(b, lang), email, name: nameOf.get(email) ?? email.split("@")[0], progress: r.progress, label: progressLabel(b.tree, v, lang) });
      }
    }
  }
  return out.sort((a, b) => b.progress - a.progress).slice(0, limit);
}

// ---------------------------------------------------------------------------
// Manual awards / revocations
// ---------------------------------------------------------------------------

export async function awardManually(input: { badgeId: string; userEmail: string; actor: string; reason: string; lang: Lang }) {
  const [b] = await loadBadges({ ids: [input.badgeId] });
  if (!b) throw new Error("badge_not_found");
  const period = periodKeyFor(b.repeatPeriod);
  const [existing] = await db
    .select()
    .from(badgeAssignments)
    .where(and(eq(badgeAssignments.badgeId, b.id), eq(badgeAssignments.userEmail, input.userEmail), eq(badgeAssignments.periodKey, period)))
    .limit(1);
  if (existing?.status === "active") return { ok: false as const, reason: "already" as const };
  let id: string;
  if (existing) {
    await db
      .update(badgeAssignments)
      .set({
        status: "active",
        source: "manual",
        awardedAt: new Date(),
        awardedBy: input.actor,
        reason: input.reason,
        revokedAt: null,
        revokedBy: null,
        revokeReason: null,
        ruleVersion: b.ruleVersion,
      })
      .where(eq(badgeAssignments.id, existing.id));
    id = existing.id;
  } else {
    const [row] = await db
      .insert(badgeAssignments)
      .values({
        badgeId: b.id,
        userEmail: input.userEmail,
        periodKey: period,
        source: "manual",
        awardedBy: input.actor,
        reason: input.reason,
        ruleVersion: b.ruleVersion,
      })
      .returning({ id: badgeAssignments.id });
    id = row.id;
  }
  await db.insert(badgeAssignmentHistory).values({
    assignmentId: id,
    badgeId: b.id,
    userEmail: input.userEmail,
    action: existing ? "restored" : "awarded_manual",
    actor: input.actor,
    reason: input.reason,
  });
  await announce(input.userEmail, b, { lang: input.lang });
  return { ok: true as const, id };
}

export async function revokeAssignment(input: { assignmentId: string; actor: string; reason: string }) {
  const [a] = await db.select().from(badgeAssignments).where(eq(badgeAssignments.id, input.assignmentId)).limit(1);
  if (!a) return false;
  if (a.status === "revoked") return true;
  await db
    .update(badgeAssignments)
    .set({ status: "revoked", revokedAt: new Date(), revokedBy: input.actor, revokeReason: input.reason })
    .where(eq(badgeAssignments.id, a.id));
  await db.insert(badgeAssignmentHistory).values({
    assignmentId: a.id,
    badgeId: a.badgeId,
    userEmail: a.userEmail,
    action: "revoked",
    actor: input.actor,
    reason: input.reason,
  });
  return true;
}

// ---------------------------------------------------------------------------
// Persisting rules
// ---------------------------------------------------------------------------

export async function saveRuleSet(badgeId: string, tree: RuleGroup, version: number) {
  const [existing] = await db.select().from(badgeRuleSets).where(eq(badgeRuleSets.badgeId, badgeId)).limit(1);
  let ruleSetId: string;
  if (existing) {
    await db.update(badgeRuleSets).set({ tree, version, updatedAt: new Date() }).where(eq(badgeRuleSets.id, existing.id));
    ruleSetId = existing.id;
    await db.delete(badgeRuleConditions).where(eq(badgeRuleConditions.ruleSetId, ruleSetId));
  } else {
    const [row] = await db.insert(badgeRuleSets).values({ badgeId, tree, version }).returning({ id: badgeRuleSets.id });
    ruleSetId = row.id;
  }
  const conds = listConditions(tree);
  if (conds.length) {
    await db.insert(badgeRuleConditions).values(
      conds.map((c) => ({
        ruleSetId,
        groupPath: c.groupPath,
        metric: c.metric,
        operator: c.operator,
        value: c.value,
        value2: c.value2 ?? null,
        params: { ...(c.params ?? {}) } as Record<string, unknown>,
      })),
    );
  }
}

// ---------------------------------------------------------------------------
// Catalog bootstrap — the 5 original badges become editable Studio badges
// ---------------------------------------------------------------------------

function cond(metric: RuleCondition["metric"], value: number): RuleGroup {
  return {
    type: "group",
    id: newNodeId(),
    op: "AND",
    children: [{ type: "condition", id: newNodeId(), metric, operator: "gte", value, params: {} }],
  };
}

const LEGACY: Array<{
  key: string;
  rarity: Rarity;
  category: BadgeCategory;
  tree: () => RuleGroup;
  design: Omit<BadgeDesign, "imageUrl">;
  fallback?: { fr: [string, string, string]; en: [string, string, string] };
}> = [
  {
    key: "first_prompt",
    rarity: "common",
    category: "contribution",
    tree: () => cond("prompts_published", 1),
    design: { shape: "circle", primaryColor: "#EB6739", secondaryColor: "#FED7AA", style: "solid", iconType: "icon", iconValue: "Rocket", showMascot: false },
  },
  {
    key: "top_contributor",
    rarity: "rare",
    category: "contribution",
    tree: () => cond("prompts_published", 5),
    design: { shape: "hexagon", primaryColor: "#012D48", secondaryColor: "#FED7AA", style: "solid", iconType: "icon", iconValue: "Flame", showMascot: false },
  },
  {
    key: "community_favorite",
    rarity: "rare",
    category: "popularity",
    tree: () => cond("reviews_received", 10),
    design: { shape: "shield", primaryColor: "#E04F7A", secondaryColor: "#FCE4EC", style: "solid", iconType: "icon", iconValue: "Heart", showMascot: false },
  },
  {
    key: "knowledge_builder",
    rarity: "rare",
    category: "collaboration",
    tree: () => cond("feedback_given", 5),
    design: { shape: "hexagon", primaryColor: "#2B7FB8", secondaryColor: "#DCEEFB", style: "solid", iconType: "icon", iconValue: "Brain", showMascot: false },
  },
  {
    key: "top3_winner",
    rarity: "epic",
    category: "ranking",
    tree: () => cond("top3_prompts", 1),
    design: { shape: "medal", primaryColor: "#E0A800", secondaryColor: "#FFF3C4", style: "solid", iconType: "icon", iconValue: "Trophy", showMascot: true },
    fallback: {
      fr: [translate('fr', "mail.top.3.winner"), translate('fr', "badges.legacy.one.of.their.prompts.reached.the.top.3"), translate('fr', "badges.legacy.one.of.your.prompts.reached.the.hub.s")],
      en: [translate('en', "mail.top.3.winner"), translate('en', "badges.legacy.one.of.their.prompts.reached.the.top.3"), translate('en', "badges.legacy.one.of.your.prompts.reached.the.hub.s")],
    },
  },
];

let catalogPromise: Promise<void> | null = null;

export function ensureBadgeCatalog(): Promise<void> {
  if (activeWorkspace()) return Promise.resolve();
  catalogPromise ??= bootstrapCatalog().catch((e) => {
    logger.error("badges.catalog_bootstrap_failed", { error: e });
    catalogPromise = null;
  });
  return catalogPromise;
}

async function bootstrapCatalog() {
  for (const l of LEGACY) {
    const fr = legacyBadgeCopy(l.key, "fr");
    const en = legacyBadgeCopy(l.key, "en");
    const [def] = await db
      .insert(badgeDefinitions)
      .values({
        key: l.key,
        name: fr?.label ?? l.fallback?.fr[0] ?? l.key,
        nameEn: en?.label ?? l.fallback?.en[0] ?? "",
        description: fr?.description ?? l.fallback?.fr[1] ?? "",
        descriptionEn: en?.description ?? l.fallback?.en[1] ?? "",
        message: fr?.message ?? l.fallback?.fr[2] ?? "",
        messageEn: en?.message ?? l.fallback?.en[2] ?? "",
        rarity: l.rarity,
        category: l.category,
        status: "active",
        createdBy: "system",
      })
      .onConflictDoNothing()
      .returning({ id: badgeDefinitions.id });
    if (!def) continue; // already in the Studio
    const tree = l.tree();
    await db.insert(badgeDesigns).values({ badgeId: def.id, ...l.design });
    await saveRuleSet(def.id, tree, 1);
    await db.insert(badgeRuleVersions).values({
      badgeId: def.id,
      version: 1,
      tree,
      design: l.design,
      applyMode: "future",
      changedBy: "system",
      note: "Badge d'origine importé dans le Badge Studio",
    });
  }
  // Awards already earned with the original system are kept as-is.
  await db.execute(sql`
    INSERT INTO badge_assignments (badge_id, user_email, period_key, source, awarded_at, reason, rule_version)
    SELECT d.id, b.user_email, '', 'auto', b.earned_at, 'Migration du badge d''origine', 1
    FROM badges b JOIN badge_definitions d ON d.key = b.badge_key
    ON CONFLICT DO NOTHING
  `);
}
