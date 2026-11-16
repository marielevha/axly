import { db } from "@/lib/db";
import { sql } from "drizzle-orm";

/**
 * A prompt may only be filed in a category that is validated (public), or in a
 * category the user proposed themselves and that is still pending.
 * Returns an error message (already localized) or null when the category is usable.
 */
export async function checkCategoryUsable(
  categoryId: string | null | undefined,
  userEmail: string,
  lang: "fr" | "en",
): Promise<string | null> {
  if (!categoryId) return null;
  if (!/^[0-9a-f-]{36}$/i.test(categoryId)) return lang === "fr" ? "Catégorie invalide." : "Invalid category.";
  const res = await db.execute<{ status: string; proposed_by_email: string | null }>(
    sql`SELECT status, proposed_by_email FROM categories WHERE id = ${categoryId}::uuid`,
  );
  const cat = res.rows[0];
  if (!cat) return lang === "fr" ? "Cette catégorie n'existe pas." : "This category does not exist.";
  if (cat.status === "approved") return null;
  if (cat.proposed_by_email && cat.proposed_by_email === userEmail) return null;
  return lang === "fr"
    ? "Cette catégorie est en attente de validation."
    : "This category is awaiting validation.";
}
