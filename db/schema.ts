import { sql } from 'drizzle-orm';
import {
  pgTable,
  uuid,
  text,
  timestamp,
  integer,
  boolean,
  jsonb,
  uniqueIndex,
  index,
  doublePrecision,
} from "drizzle-orm/pg-core";

// ---------------------------------------------------------------------------
// Contributor profiles. Identity comes from the platform's built-in SSO
// (email is the stable key); this table only holds the Axly-specific extras:
// team, job title, color and preferences.
// ---------------------------------------------------------------------------
export const profiles = pgTable(
  "profiles",
  {
    // Historical dates may be unknown; defaults apply to new records.
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    nickname: text("nickname"),
    hideIdentity: boolean("hide_identity").notNull().default(false),
    team: text("team").notNull().default("General"),
    title: text("title").notNull().default("Contributor"),
    color: text("color").notNull().default("#EB6739"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("profiles_email_idx").on(t.email), uniqueIndex('profiles_nickname_unique_idx').on(sql`lower(trim(${t.nickname}))`)],
);

// ---------------------------------------------------------------------------
// Prompt library taxonomy
// ---------------------------------------------------------------------------
export const reservedNicknames = pgTable('reserved_nicknames', {
  id: uuid('id').primaryKey().defaultRandom(),
  nickname: text('nickname').notNull(),
  isSystem: boolean('is_system').notNull().default(false),
  createdBy: text('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [uniqueIndex('reserved_nicknames_unique_idx').on(sql`lower(trim(${t.nickname}))`)]);

export const categories = pgTable(
  "categories",
  {
    // Historical dates may be unknown; defaults apply to new records.
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description").notNull().default(""),
    icon: text("icon").notNull().default("Sparkles"),
    // approved = visible to everyone · pending = proposed by a user, awaiting an admin
    status: text("status").notNull().default("approved"),
    proposedByEmail: text("proposed_by_email"),
    proposedByName: text("proposed_by_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("categories_slug_idx").on(t.slug)],
);

// ---------------------------------------------------------------------------
// Recommended AI models (same moderation lifecycle as categories).
// "Any model" is built-in and is not stored here.
// ---------------------------------------------------------------------------
export const aiModels = pgTable(
  "ai_models",
  {
    // Historical dates may be unknown; defaults apply to new records.
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    // approved = visible to everyone · pending = proposed by a user, awaiting a moderator/admin
    status: text("status").notNull().default("approved"),
    proposedByEmail: text("proposed_by_email"),
    proposedByName: text("proposed_by_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("ai_models_slug_idx").on(t.slug)],
);

// ---------------------------------------------------------------------------
// Prompts. `status`: draft | published | archived. `visibility`: team | private
// ---------------------------------------------------------------------------
export const prompts = pgTable(
  "prompts",
  {
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deletedBy: text('deleted_by'),
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    body: text("body").notNull().default(""),
    categoryId: uuid("category_id").references(() => categories.id),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    aiModel: text("ai_model").notNull().default("Any model"),
    difficulty: text("difficulty").notNull().default("Intermediate"),
    variables: jsonb("variables").$type<string[]>().notNull().default([]),
    variableTypes: jsonb("variable_types").$type<Record<string, "text" | "longtext" | "number" | "date" | "choice">>().notNull().default({}),
    variableOptions: jsonb("variable_options").$type<Record<string, string[]>>().notNull().default({}),
    status: text("status").notNull().default("draft"),
    visibility: text("visibility").notNull().default("team"),
    authorEmail: text("author_email").notNull(),
    authorName: text("author_name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    challengeId: uuid("challenge_id"),
  },
  (t) => [
    index("prompts_author_idx").on(t.authorEmail),
    index("prompts_status_idx").on(t.status),
    index("prompts_category_idx").on(t.categoryId),
  ],
);

// Version history for prompts
export const promptVersions = pgTable(
  "prompt_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    promptId: uuid("prompt_id")
      .notNull()
      .references(() => prompts.id, { onDelete: "cascade" }),
    versionNumber: integer("version_number").notNull(),
    body: text("body").notNull(),
    note: text("note").notNull().default(""),
    authorEmail: text("author_email").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("prompt_versions_prompt_idx").on(t.promptId)],
);

// One rating (1-5 stars) per user per prompt — can be updated, never own prompt
export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    promptId: uuid("prompt_id")
      .notNull()
      .references(() => prompts.id, { onDelete: "cascade" }),
    userEmail: text("user_email").notNull(),
    userName: text("user_name").notNull(),
    rating: integer("rating").notNull(),
    comment: text("comment").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("reviews_prompt_user_idx").on(t.promptId, t.userEmail),
    index("reviews_prompt_idx").on(t.promptId),
  ],
);

// Threaded comments with mentions and reactions
export const comments = pgTable(
  "comments",
  {
    // Historical dates may be unknown; defaults apply to new records.
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
    id: uuid("id").primaryKey().defaultRandom(),
    promptId: uuid("prompt_id")
      .notNull()
      .references(() => prompts.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id"),
    body: text("body").notNull(),
    mentions: jsonb("mentions").$type<string[]>().notNull().default([]),
    authorEmail: text("author_email").notNull(),
    authorName: text("author_name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    editedAt: timestamp("edited_at", { withTimezone: true }),
  },
  (t) => [index("comments_prompt_idx").on(t.promptId), index("comments_parent_idx").on(t.parentId)],
);

// Emoji reactions on comments (one per user per comment per emoji)
export const commentReactions = pgTable(
  "comment_reactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    commentId: uuid("comment_id")
      .notNull()
      .references(() => comments.id, { onDelete: "cascade" }),
    userEmail: text("user_email").notNull(),
    emoji: text("emoji").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("comment_reactions_unique_idx").on(t.commentId, t.userEmail, t.emoji)],
);

// Favorites — one click add/remove
export const favorites = pgTable(
  "favorites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    promptId: uuid("prompt_id")
      .notNull()
      .references(() => prompts.id, { onDelete: "cascade" }),
    userEmail: text("user_email").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("favorites_prompt_user_idx").on(t.promptId, t.userEmail)],
);

// Collections — private or shared thematic groupings
export const collections = pgTable("collections", {
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deletedBy: text('deleted_by'),
    // Historical dates may be unknown; defaults apply to new records.
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  ownerEmail: text("owner_email").notNull(),
  ownerName: text("owner_name").notNull(),
  isShared: boolean("is_shared").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const collectionPrompts = pgTable(
  "collection_prompts",
  {
    // Historical dates may be unknown; defaults apply to new records.
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    id: uuid("id").primaryKey().defaultRandom(),
    collectionId: uuid("collection_id")
      .notNull()
      .references(() => collections.id, { onDelete: "cascade" }),
    promptId: uuid("prompt_id")
      .notNull()
      .references(() => prompts.id, { onDelete: "cascade" }),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("collection_prompts_unique_idx").on(t.collectionId, t.promptId)],
);

// Real usage signals — every copy is a row (counts are computed, never faked)
export const promptCopies = pgTable(
  "prompt_copies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    promptId: uuid("prompt_id")
      .notNull()
      .references(() => prompts.id, { onDelete: "cascade" }),
    userEmail: text("user_email").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("prompt_copies_prompt_idx").on(t.promptId)],
);

export const promptViews = pgTable(
  "prompt_views",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    promptId: uuid("prompt_id")
      .notNull()
      .references(() => prompts.id, { onDelete: "cascade" }),
    userEmail: text("user_email"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("prompt_views_prompt_idx").on(t.promptId)],
);

// Community activity feed (typed events, rendered as-is)
export const activities = pgTable(
  "activities",
  {
    collectionId: uuid('collection_id'),
    id: uuid("id").primaryKey().defaultRandom(),
    type: text("type").notNull(), // publish | review | comment | copy | favorite | collection | top3 | badge
    actorEmail: text("actor_email").notNull(),
    actorName: text("actor_name").notNull(),
    promptId: uuid("prompt_id").references(() => prompts.id, { onDelete: "set null" }),
    promptTitle: text("prompt_title").notNull().default(""),
    detail: text("detail").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("activities_created_idx").on(t.createdAt)],
);

// In-app notifications per user
export const notifications = pgTable(
  "notifications",
  {
    // Historical dates may be unknown; defaults apply to new records.
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
    id: uuid("id").primaryKey().defaultRandom(),
    userEmail: text("user_email").notNull(),
    type: text("type").notNull(), // top3 | badge | mention | review | comment
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    promptId: uuid("prompt_id"),
    badgeId: uuid("badge_id"),
    isRead: boolean("is_read").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("notifications_user_idx").on(t.userEmail, t.isRead)],
);

// Badge awards, computed from real contributions
export const badges = pgTable(
  "badges",
  {
    // Historical dates may be unknown; defaults apply to new records.
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    id: uuid("id").primaryKey().defaultRandom(),
    userEmail: text("user_email").notNull(),
    badgeKey: text("badge_key").notNull(), // first_prompt | top_contributor | community_favorite | top3_winner | knowledge_builder
    earnedAt: timestamp("earned_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("badges_user_key_idx").on(t.userEmail, t.badgeKey)],
);

// ===========================================================================
// BADGE STUDIO — dynamic badges designed by administrators (no-code rules)
// ===========================================================================

/** A badge definition (the "badge" entity of the Studio). */
export const badgeDefinitions = pgTable(
  "badge_definitions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    key: text("key").notNull(),
    name: text("name").notNull(),
    nameEn: text("name_en").notNull().default(""),
    description: text("description").notNull().default(""),
    descriptionEn: text("description_en").notNull().default(""),
    message: text("message").notNull().default(""),
    messageEn: text("message_en").notNull().default(""),
    rarity: text("rarity").notNull().default("common"), // common | rare | epic | legendary
    category: text("category").notNull().default("contribution"), // contribution | popularity | collaboration | quality | ranking | event
    status: text("status").notNull().default("draft"), // draft | active | suspended | archived
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    visibleOnProfile: boolean("visible_on_profile").notNull().default(true),
    repeatable: boolean("repeatable").notNull().default(false),
    repeatPeriod: text("repeat_period").notNull().default("none"), // none | weekly | monthly
    temporary: boolean("temporary").notNull().default(false),
    ruleVersion: integer("rule_version").notNull().default(1),
    createdBy: text("created_by").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("badge_definitions_key_idx").on(t.key), index("badge_definitions_status_idx").on(t.status)],
);

/** Visual design of a badge. */
export const badgeDesigns = pgTable(
  "badge_designs",
  {
    // Historical dates may be unknown; defaults apply to new records.
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    id: uuid("id").primaryKey().defaultRandom(),
    badgeId: uuid("badge_id")
      .notNull()
      .references(() => badgeDefinitions.id, { onDelete: "cascade" }),
    shape: text("shape").notNull().default("circle"), // circle | hexagon | shield | medal
    primaryColor: text("primary_color").notNull().default("#EB6739"),
    secondaryColor: text("secondary_color").notNull().default("#FED7AA"),
    style: text("style").notNull().default("solid"), // solid | soft | outline
    iconType: text("icon_type").notNull().default("icon"), // icon | emoji | image
    iconValue: text("icon_value").notNull().default("Award"),
    imageData: text("image_data"),
    showMascot: boolean("show_mascot").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("badge_designs_badge_idx").on(t.badgeId)],
);

/** Current rule of a badge (tree of AND/OR groups and conditions). */
export const badgeRuleSets = pgTable(
  "badge_rule_sets",
  {
    // Historical dates may be unknown; defaults apply to new records.
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    id: uuid("id").primaryKey().defaultRandom(),
    badgeId: uuid("badge_id")
      .notNull()
      .references(() => badgeDefinitions.id, { onDelete: "cascade" }),
    version: integer("version").notNull().default(1),
    tree: jsonb("tree").$type<unknown>().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("badge_rule_sets_badge_idx").on(t.badgeId)],
);

/** Flattened copy of each condition of the current rule (for reporting). */
export const badgeRuleConditions = pgTable(
  "badge_rule_conditions",
  {
    // Historical dates may be unknown; defaults apply to new records.
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
    id: uuid("id").primaryKey().defaultRandom(),
    ruleSetId: uuid("rule_set_id")
      .notNull()
      .references(() => badgeRuleSets.id, { onDelete: "cascade" }),
    groupPath: text("group_path").notNull().default(""),
    metric: text("metric").notNull(),
    operator: text("operator").notNull(),
    value: doublePrecision("value").notNull().default(0),
    value2: doublePrecision("value2"),
    params: jsonb("params").$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [index("badge_rule_conditions_set_idx").on(t.ruleSetId)],
);

/** History of every rule / design change. */
export const badgeRuleVersions = pgTable(
  "badge_rule_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    badgeId: uuid("badge_id")
      .notNull()
      .references(() => badgeDefinitions.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    tree: jsonb("tree").$type<unknown>().notNull(),
    design: jsonb("design").$type<unknown>(),
    applyMode: text("apply_mode").notNull().default("future"), // future | recompute
    changedBy: text("changed_by").notNull().default(""),
    note: text("note").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("badge_rule_versions_badge_idx").on(t.badgeId)],
);

/** Badge awarded to a user (automatic or manual). */
export const badgeAssignments = pgTable(
  "badge_assignments",
  {
    // Historical dates may be unknown; defaults apply to new records.
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
    id: uuid("id").primaryKey().defaultRandom(),
    badgeId: uuid("badge_id")
      .notNull()
      .references(() => badgeDefinitions.id, { onDelete: "cascade" }),
    userEmail: text("user_email").notNull(),
    periodKey: text("period_key").notNull().default(""),
    source: text("source").notNull().default("auto"), // auto | manual
    awardedAt: timestamp("awarded_at", { withTimezone: true }).notNull().defaultNow(),
    awardedBy: text("awarded_by"),
    reason: text("reason").notNull().default(""),
    evidence: jsonb("evidence").$type<Record<string, unknown>>().notNull().default({}),
    ruleVersion: integer("rule_version").notNull().default(1),
    status: text("status").notNull().default("active"), // active | revoked
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedBy: text("revoked_by"),
    revokeReason: text("revoke_reason"),
  },
  (t) => [
    uniqueIndex("badge_assignments_unique_idx").on(t.badgeId, t.userEmail, t.periodKey),
    index("badge_assignments_user_idx").on(t.userEmail),
  ],
);

/** Audit trail of awards / revocations. */
export const badgeAssignmentHistory = pgTable(
  "badge_assignment_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    assignmentId: uuid("assignment_id"),
    badgeId: uuid("badge_id").notNull(),
    userEmail: text("user_email").notNull(),
    action: text("action").notNull(), // awarded_auto | awarded_manual | revoked | restored | recomputed_revoked
    actor: text("actor").notNull().default("system"),
    reason: text("reason").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("badge_assignment_history_created_idx").on(t.createdAt)],
);

/** Log of evaluation runs (event-driven, periodic, recompute). */
export const badgeEvaluationLogs = pgTable(
  "badge_evaluation_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trigger: text("trigger").notNull(),
    userEmail: text("user_email"),
    result: text("result").notNull().default("ok"),
    details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("badge_evaluation_logs_created_idx").on(t.createdAt)],
);

/** Simple community challenges (admins create them, authors attach prompts). */
export const challenges = pgTable(
  "challenges",
  {
    // Historical dates may be unknown; defaults apply to new records.
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    categoryId: uuid("category_id"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    status: text("status").notNull().default("active"), // active | archived
    createdBy: text("created_by").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
);
