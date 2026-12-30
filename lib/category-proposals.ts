import { getDatabasePool } from '@/lib/db';
import { activeWorkspace } from '@/lib/workspace-context';
import { databaseProvider } from '@/lib/database-config';
import { identityTransaction, type IdentityQuery, type IdentityResult } from '@/lib/identity-transaction';
import { workspaceTransaction } from '@/lib/workspace-transaction';
import { translate, type MessageKey, type MessageParams } from '@/lib/translations';

export const MAX_PENDING_CATEGORIES = 3;
const publicColumns = 'id,name,slug,description,icon,status';
export interface UsableCategory { id: string; name: string; slug: string; description: string; icon: string; status: string }
export class CategoryProposalError extends Error {
  constructor(readonly key: MessageKey, readonly status = 400, readonly params: MessageParams = {}, readonly existing?: UsableCategory) {
    super(translate('en', key, params));
  }
}
export function normalizeCategoryProposal(input: { name?: unknown; description?: unknown }) {
  if (typeof input.name !== 'string') throw new CategoryProposalError('ai.models.name.is.required.2.characters.minimum');
  const name = input.name.trim().replace(/\s+/g, ' ');
  if (name.length < 2) throw new CategoryProposalError('ai.models.name.is.required.2.characters.minimum');
  if (name.length > 60) throw new CategoryProposalError('ai.models.name.is.too.long.60.characters.max');
  if (input.description != null && typeof input.description !== 'string') throw new CategoryProposalError('ai.models.invalid.request');
  const slug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'categorie';
  return { name, slug, description: typeof input.description === 'string' ? input.description.trim().slice(0, 200) : '' };
}

/** Active database context only; never return another user's pending category or identity. */
export async function listUsableCategories(email: string, limit = 20, cursor: string | null = null) {
  const result = await getDatabasePool().query(`SELECT ${publicColumns} FROM categories
    WHERE (status='approved' OR (status='pending' AND proposed_by_email=$1))
      AND ($3::text IS NULL OR CAST(id AS text)<$3) ORDER BY id DESC LIMIT $2`, [email, limit + 1, cursor]);
  return { categories: result.rows.slice(0, limit), nextCursor: result.rows.length > limit ? String(result.rows[limit - 1].id) : null };
}

/** Shared app/MCP validation and transactional quota. MCP callers always pass approved=false. */
export async function createCategoryProposal(input: { name?: unknown; description?: unknown }, actor: { email: string; name: string }, approved = false): Promise<UsableCategory> {
  const value = normalizeCategoryProposal(input);
  const context = activeWorkspace();
  const transaction = context ? workspaceTransaction : identityTransaction;
  return transaction((function* (): Generator<IdentityQuery, UsableCategory, IdentityResult> {
    // A per-workspace lock prevents simultaneous proposals from bypassing the pending quota.
    if (databaseProvider === 'postgres') yield { sql: 'SELECT pg_advisory_xact_lock(hashtextextended($1,0))', params: ['category-proposals:' + (context?.id ?? 'community')] };
    const found = (yield { sql: `SELECT ${publicColumns},proposed_by_email FROM categories WHERE slug=$1`, params: [value.slug] }).rows[0];
    if (found) {
      const usable = found.status === 'approved' || found.status === 'pending' && found.proposed_by_email === actor.email;
      const existing = usable ? Object.fromEntries(publicColumns.split(',').map(key => [key, found[key]])) as unknown as UsableCategory : undefined;
      throw new CategoryProposalError(found.status === 'pending' ? 'categories.has.already.been.proposed.and.is.awaiting.validation' : 'categories.the.category.already.exists.pick.it.from.the', 409, { name: value.name }, existing);
    }
    if (!approved) {
      const count = (yield { sql: "SELECT count(*) AS n FROM categories WHERE status='pending' AND proposed_by_email=$1", params: [actor.email] }).rows[0];
      if (Number(count.n) >= MAX_PENDING_CATEGORIES) throw new CategoryProposalError('categories.you.already.have.proposals.waiting.hang.on.while', 429, { MAX_PENDING_PER_USER: MAX_PENDING_CATEGORIES });
    }
    const created = (yield { sql: `INSERT INTO categories (name,slug,description,icon,status,proposed_by_email,proposed_by_name) VALUES ($1,$2,$3,'Sparkles',$4,$5,$6) RETURNING ${publicColumns}`,
      params: [value.name, value.slug, value.description, approved ? 'approved' : 'pending', approved ? null : actor.email, approved ? null : actor.name] }).rows[0];
    return created as unknown as UsableCategory;
  })());
}
