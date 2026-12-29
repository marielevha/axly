import { getIdentityPool } from '@/lib/db';
import { randomInt } from 'node:crypto';
import { ensureWorkspaces } from '@/lib/workspaces';
import { workspaceSlugIssue, type WorkspaceSlugAvailability } from '@/lib/workspace-slugs';

/** Disclose availability only, never organization IDs, names, members or billing data. */
export async function workspaceSlugAvailability(slug: string): Promise<WorkspaceSlugAvailability> {
  const issue = workspaceSlugIssue(slug);
  if (issue === 'invalid') return { slug, available: false, reason: issue, suggestions: [] };
  await ensureWorkspaces();
  const suffixes = [...Array.from({ length: 30 }, (_, i) => `-${i + 2}`), ...Array.from({ length: 6 }, () => `-${randomInt(1000, 1000000)}`)];
  const candidates = [...new Set([slug, ...suffixes.map(suffix => {
    return slug.slice(0, 63 - suffix.length).replace(/-+$/g, '') + suffix;
  })])];
  const result = await getIdentityPool().query<{ slug: string }>(
    `SELECT slug FROM organizations WHERE slug IN (${candidates.map((_, i) => `$${i + 1}`).join(',')})`, candidates,
  );
  const used = new Set(result.rows.map(row => row.slug));
  const available = !issue && !used.has(slug);
  return { slug, available, reason: issue ?? (available ? null : 'taken'), suggestions: available ? [] : candidates.slice(1).filter(candidate => !workspaceSlugIssue(candidate) && !used.has(candidate)).slice(0, 3) };
}
export function isWorkspaceSlugConflict(error: unknown): boolean {
  const e = error as { code?: string; constraint?: string; message?: string } | null;
  return Boolean(e && (e.code === '23505' && e.constraint === 'organizations_slug_key'
    || e.message?.includes('UNIQUE constraint failed: organizations.slug')));
}
