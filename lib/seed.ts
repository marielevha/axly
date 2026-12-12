import { ensureBadgeCatalog } from "@/lib/badge-engine";
import { db } from "@/lib/db";
import { activeWorkspace } from '@/lib/workspace-context';
import {
  profiles,
  categories,
  prompts,
  promptVersions,
  reviews,
  comments,
  favorites,
  collections,
  collectionPrompts,
  promptCopies,
  promptViews,
  activities,
  badges,
  notifications,
} from "@/db/schema";
import { VARIABLE_TYPES, type VariableType } from "@/lib/types";
import { sql } from "drizzle-orm";
import {
  SEED_CATEGORIES,
  SEED_CONTRIBUTORS,
  SEED_PROMPTS,
  SEED_COLLECTIONS,
  SEED_ACTIVITIES_EXTRA,
} from "@/lib/seed-data";

function daysAgo(n: number): Date {
  return new Date(Date.now() - n * 24 * 60 * 60 * 1000);
}

// Extract {variable} placeholders from a prompt body
export function extractVariables(body: string): string[] {
  const found = new Set<string>();
  const re = /\{([a-zA-Z0-9_ -]+)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body)) !== null) found.add(m[1].trim());
  return Array.from(found);
}

/** Keep only valid types for variables that actually exist in the body. */
export function sanitizeVariableTypes(
  variables: string[],
  input: unknown,
): Record<string, VariableType> {
  const src = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const out: Record<string, VariableType> = {};
  for (const v of variables) {
    const ty = src[v];
    out[v] = typeof ty === "string" && (VARIABLE_TYPES as string[]).includes(ty) ? (ty as VariableType) : "text";
  }
  return out;
}

export const MAX_CHOICE_OPTIONS = 20;
export const MAX_CHOICE_LENGTH = 80;

/** Keep the option lists of "choice" variables only: trimmed, unique, at most 20 values of 80 characters. */
export function sanitizeVariableOptions(
  types: Record<string, VariableType>,
  input: unknown,
): Record<string, string[]> {
  const src = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const out: Record<string, string[]> = {};
  for (const [v, ty] of Object.entries(types)) {
    if (ty !== "choice") continue;
    const raw = Array.isArray(src[v]) ? (src[v] as unknown[]) : [];
    const seen = new Set<string>();
    const list: string[] = [];
    for (const item of raw) {
      if (typeof item !== "string") continue;
      const val = item.trim().slice(0, MAX_CHOICE_LENGTH);
      if (!val || seen.has(val.toLowerCase())) continue;
      seen.add(val.toLowerCase());
      list.push(val);
      if (list.length >= MAX_CHOICE_OPTIONS) break;
    }
    out[v] = list;
  }
  return out;
}

let seedPromise: Promise<void> | null = null;

/**
 * Idempotent lazy seeding: fills the database with realistic sample data the
 * first time an API route needs it. Safe to call on every request — after the
 * first run it short-circuits on a flag stored in memory + a profiles count.
 */
export function ensureSeeded(): Promise<void> {
  if (activeWorkspace()) return Promise.resolve();
  seedPromise ??= runSeed().then(() => ensureBadgeCatalog());
  return seedPromise;
}

async function runSeed(): Promise<void> {
  try {
    // Count physical rows, including trash, so deleting content never re-seeds demos.
    const existing = await db.select({ n: sql<number>`count(*)::int` }).from(prompts);
    if ((existing[0]?.n ?? 0) > 0) return; // already seeded

    // --- profiles ---------------------------------------------------------
    await db.insert(profiles).values(
      SEED_CONTRIBUTORS.map((c) => ({
        email: c.email,
        name: c.name,
        team: c.team,
        title: c.title,
        color: c.color,
        createdAt: daysAgo(90),
      })),
    );

    // --- categories ---------------------------------------------------------
    const catRows = await db
      .insert(categories)
      .values(
        SEED_CATEGORIES.map((c) => ({
          name: c.name,
          slug: c.slug,
          description: c.description,
          icon: c.icon,
        })),
      )
      .returning({ id: categories.id, slug: categories.slug });
    const catBySlug = new Map(catRows.map((c) => [c.slug, c.id]));
    const contributorByEmail = new Map(SEED_CONTRIBUTORS.map((c) => [c.email, c]));

    // --- prompts + reviews + copies + comments -------------------------------
    const promptIdByTitle = new Map<string, string>();

    for (const p of SEED_PROMPTS) {
      const author = contributorByEmail.get(p.authorEmail);
      const publishedAt = daysAgo(p.daysAgo);
      const [row] = await db
        .insert(prompts)
        .values({
          title: p.title,
          description: p.description,
          body: p.body,
          categoryId: catBySlug.get(p.categorySlug) ?? null,
          tags: p.tags,
          aiModel: p.aiModel,
          difficulty: p.difficulty,
          variables: extractVariables(p.body),
          status: "published",
          visibility: "team",
          authorEmail: p.authorEmail,
          authorName: author?.name ?? p.authorEmail,
          createdAt: publishedAt,
          updatedAt: publishedAt,
          publishedAt,
        })
        .returning({ id: prompts.id });
      promptIdByTitle.set(p.title, row.id);

      // version 1
      await db.insert(promptVersions).values({
        promptId: row.id,
        versionNumber: 1,
        body: p.body,
        note: "Initial version",
        authorEmail: p.authorEmail,
        createdAt: publishedAt,
      });

      // reviews
      if (p.reviews.length > 0) {
        await db.insert(reviews).values(
          p.reviews.map((r) => ({
            promptId: row.id,
            userEmail: r.email,
            userName: contributorByEmail.get(r.email)?.name ?? r.email,
            rating: r.rating,
            comment: r.comment,
            createdAt: daysAgo(r.daysAgo),
            updatedAt: daysAgo(r.daysAgo),
          })),
        );
      }

      // copies
      if (p.copiesBy.length > 0) {
        await db.insert(promptCopies).values(
          p.copiesBy.map((c) => ({
            promptId: row.id,
            userEmail: c.email,
            createdAt: daysAgo(c.daysAgo),
          })),
        );
      }

      // a few views
      if (p.copiesBy.length > 0) await db.insert(promptViews).values(
        p.copiesBy.slice(0, 3).map((c) => ({
          promptId: row.id,
          userEmail: c.email,
          createdAt: daysAgo(c.daysAgo),
        })),
      );

      // comments + replies
      for (const c of p.comments ?? []) {
        const [parentRow] = await db
          .insert(comments)
          .values({
            promptId: row.id,
            parentId: null,
            body: c.body,
            mentions: [],
            authorEmail: c.email,
            authorName: contributorByEmail.get(c.email)?.name ?? c.email,
            createdAt: daysAgo(c.daysAgo),
          })
          .returning({ id: comments.id });
        for (const r of c.replies ?? []) {
          await db.insert(comments).values({
            promptId: row.id,
            parentId: parentRow.id,
            body: r.body,
            mentions: [],
            authorEmail: r.email,
            authorName: contributorByEmail.get(r.email)?.name ?? r.email,
            createdAt: daysAgo(r.daysAgo),
          });
        }
      }
    }

    // --- favorites (cross-team favorites for realism) ------------------------
    const favPairs: { promptId: string; email: string }[] = [
      { promptId: "The Socratic Code Reviewer", email: "claire.moreau@example.com" },
      { promptId: "The Socratic Code Reviewer", email: "sofia.rossi@example.com" },
      { promptId: "Landing Page Copy That Converts", email: "leo.marchand@example.com" },
      { promptId: "Landing Page Copy That Converts", email: "claire.moreau@example.com" },
      { promptId: "Dataset Storyteller", email: "amelie.durand@example.com" },
      { promptId: "Ruthless Editor", email: "sofia.rossi@example.com" },
      { promptId: "Ruthless Editor", email: "jonas.keller@example.com" },
      { promptId: "UX Critique Without Ego", email: "amelie.durand@example.com" },
      { promptId: "Meeting Notes → Decisions & Actions", email: "yassine.benali@example.com" },
      { promptId: "Cold Email Personalizer", email: "sofia.rossi@example.com" },
      { promptId: "Brand Voice Mirror", email: "amelie.durand@example.com" },
    ];
    for (const f of favPairs) {
      const pid = promptIdByTitle.get(f.promptId);
      if (pid) await db.insert(favorites).values({ promptId: pid, userEmail: f.email });
    }

    // --- collections ---------------------------------------------------------
    for (const col of SEED_COLLECTIONS) {
      const owner = contributorByEmail.get(col.ownerEmail);
      const [colRow] = await db
        .insert(collections)
        .values({
          name: col.name,
          description: col.description,
          ownerEmail: col.ownerEmail,
          ownerName: owner?.name ?? col.ownerEmail,
          isShared: col.isShared,
          createdAt: daysAgo(30),
        })
        .returning({ id: collections.id });
      for (const t of col.promptTitles) {
        const pid = promptIdByTitle.get(t);
        if (pid)
          await db.insert(collectionPrompts).values({ collectionId: colRow.id, promptId: pid });
      }
    }

    // --- activities (publish / review / copy / comment events) ----------------
    const activityRows: (typeof activities.$inferInsert)[] = [];
    for (const p of SEED_PROMPTS) {
      const author = contributorByEmail.get(p.authorEmail);
      activityRows.push({
        type: "publish",
        actorEmail: p.authorEmail,
        actorName: author?.name ?? p.authorEmail,
        promptId: promptIdByTitle.get(p.title) ?? null,
        promptTitle: p.title,
        detail: "published a new prompt",
        createdAt: daysAgo(p.daysAgo),
      });
      for (const r of p.reviews.slice(0, 2)) {
        activityRows.push({
          type: "review",
          actorEmail: r.email,
          actorName: contributorByEmail.get(r.email)?.name ?? r.email,
          promptId: promptIdByTitle.get(p.title) ?? null,
          promptTitle: p.title,
          detail: `rated it ${r.rating}/5`,
          createdAt: daysAgo(r.daysAgo),
        });
      }
      for (const c of p.copiesBy.slice(0, 2)) {
        activityRows.push({
          type: "copy",
          actorEmail: c.email,
          actorName: contributorByEmail.get(c.email)?.name ?? c.email,
          promptId: promptIdByTitle.get(p.title) ?? null,
          promptTitle: p.title,
          detail: "copied this prompt",
          createdAt: daysAgo(c.daysAgo),
        });
      }
    }
    for (const a of SEED_ACTIVITIES_EXTRA) {
      activityRows.push({
        type: a.type,
        actorEmail: a.actorEmail,
        actorName: contributorByEmail.get(a.actorEmail)?.name ?? a.actorEmail,
        promptId: null,
        promptTitle: a.promptTitle,
        detail: a.detail,
        createdAt: daysAgo(a.daysAgo),
      });
    }
    activityRows.sort((a, b) => (b.createdAt as Date).getTime() - (a.createdAt as Date).getTime());
    await db.insert(activities).values(activityRows);

    // --- badges (from real contribution counts) -------------------------------
    const badgeRows: (typeof badges.$inferInsert)[] = [];
    for (const c of SEED_CONTRIBUTORS) {
      const authored = SEED_PROMPTS.filter((p) => p.authorEmail === c.email).length;
      const reviewsGiven = SEED_PROMPTS.reduce(
        (acc, p) => acc + p.reviews.filter((r) => r.email === c.email).length,
        0,
      );
      const commentsGiven = SEED_PROMPTS.reduce(
        (acc, p) =>
          acc + (p.comments ?? []).filter((x) => x.email === c.email).length +
            (p.comments ?? []).reduce((ra, x) => ra + (x.replies ?? []).filter((r) => r.email === c.email).length, 0),
        0,
      );
      if (authored >= 1) badgeRows.push({ userEmail: c.email, badgeKey: "first_prompt", earnedAt: daysAgo(70) });
      if (authored >= 5) badgeRows.push({ userEmail: c.email, badgeKey: "top_contributor", earnedAt: daysAgo(30) });
      const reviewsReceived = SEED_PROMPTS.filter((p) => p.authorEmail === c.email)
        .reduce((acc, p) => acc + p.reviews.length, 0);
      if (reviewsReceived >= 10) badgeRows.push({ userEmail: c.email, badgeKey: "community_favorite", earnedAt: daysAgo(25) });
      if (reviewsGiven + commentsGiven >= 5) badgeRows.push({ userEmail: c.email, badgeKey: "knowledge_builder", earnedAt: daysAgo(18) });
    }
    await db.insert(badges).values(badgeRows);
  } catch (err) {
    seedPromise = null; // allow retry on next request
    throw err;
  }
}
