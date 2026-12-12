import { scopeKey } from '@/lib/workspace-context';
import { db } from "@/lib/db";
import { aiModels } from "@/db/schema";
import { sql } from "drizzle-orm";

/** Built-in value, always available, never stored in the table. */
export const ANY_MODEL = "Any model";

const DEFAULT_MODELS = ["GPT-5", "Claude 4.5", "Gemini 3", "Llama 4", "Mistral Large"];

export function slugifyModel(name: string): string {
  return (
    name
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "modele"
  );
}

/** Slugs that cannot be created because they mean "any model". */
export function isReservedModel(name: string): boolean {
  const s = slugifyModel(name);
  return s === "any-model" || s === "tous-modeles" || s === "tous-les-modeles";
}

const seeds = new Map<string, Promise<void>>();

/** Seeds the historical list as validated models (once per process, idempotent). */
export function ensureAiModels(): Promise<void> {
  const key = scopeKey();
  const existing = seeds.get(key);
  if (existing) return existing;
  const seeding = (async () => {
    try {
      await db
        .insert(aiModels)
        .values(DEFAULT_MODELS.map((name) => ({ name, slug: slugifyModel(name), status: "approved" })))
        .onConflictDoNothing();
      // models already used by existing prompts but missing from the list
      await db.execute(sql`
        INSERT INTO ai_models (name, slug, status)
        SELECT DISTINCT p.ai_model, COALESCE(NULLIF(trim(both '-' from regexp_replace(lower(p.ai_model), '[^a-z0-9]+', '-', 'g')), ''), 'modele'), 'approved'
        FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p
        WHERE p.ai_model <> ${ANY_MODEL}
          AND NOT EXISTS (SELECT 1 FROM ai_models m WHERE m.name = p.ai_model)
        ON CONFLICT DO NOTHING
      `);
    } catch (e) {
      seeds.delete(key);
      throw e;
    }
  })();
  seeds.set(key, seeding);
  return seeding;
}

/**
 * A prompt may only recommend a validated model, or a model the user proposed
 * themselves that is still pending. Returns a localized error message or null.
 */
export async function checkModelUsable(
  name: string | null | undefined,
  userEmail: string,
  lang: "fr" | "en",
): Promise<string | null> {
  if (!name || name === ANY_MODEL) return null;
  await ensureAiModels();
  const res = await db.execute<{ status: string; proposed_by_email: string | null }>(
    sql`SELECT status, proposed_by_email FROM ai_models WHERE name = ${name}`,
  );
  const m = res.rows[0];
  if (!m) return lang === "fr" ? "Ce modèle n'existe pas." : "This model does not exist.";
  if (m.status === "approved") return null;
  if (m.proposed_by_email && m.proposed_by_email === userEmail) return null;
  return lang === "fr" ? "Ce modèle est en attente de validation." : "This model is awaiting validation.";
}
