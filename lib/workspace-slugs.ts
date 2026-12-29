export const RESERVED_WORKSPACE_SLUGS = new Set(['community', 'admin', 'api', 'new', 'create']);
export function workspaceSlugIssue(slug: string): 'invalid' | 'reserved' | null {
  if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(slug)) return 'invalid';
  return RESERVED_WORKSPACE_SLUGS.has(slug) ? 'reserved' : null;
}
export function workspaceSlugFromName(name: string): string {
  if (!name.trim()) return '';
  let slug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-').slice(0, 63).replace(/^-+|-+$/g, '');
  if (!slug) slug = 'team';
  if (slug.length < 2 || RESERVED_WORKSPACE_SLUGS.has(slug)) slug += '-team';
  return slug;
}
export function workspaceNameKey(name: string): string {
  return name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}
export function duplicateWorkspaceNames(workspaces: { name: string }[]): Set<string> {
  const seen = new Set<string>(), duplicates = new Set<string>();
  for (const workspace of workspaces) {
    const key = workspaceNameKey(workspace.name);
    if (seen.has(key)) duplicates.add(key);
    seen.add(key);
  }
  return duplicates;
}
export interface WorkspaceSlugAvailability {
  slug: string;
  available: boolean;
  reason: 'invalid' | 'reserved' | 'taken' | null;
  suggestions: string[];
}
