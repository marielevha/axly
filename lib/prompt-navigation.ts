import { PUBLIC_ID, splitPublicLocale } from './public-routes';

/** Keep the source page across the server-rendered prompt page's remount. */
export function promptReturnStorageKey(promptId: string, workspaceSlug: string | null): string {
  return `axly:prompt-return:${workspaceSlug ?? 'community'}:${promptId}`;
}

export function editorReturnStorageKey(promptId: string | null, workspaceSlug: string | null): string {
  return `axly:editor-return:${workspaceSlug ?? 'community'}:${promptId ?? 'new'}`;
}

function returnSection(path: string, workspaceSlug: string | null): string | null {
  if (!path.startsWith('/') || path.startsWith('//') || /[\\\u0000-\u001f\u007f]/.test(path)) return null;
  const pathname = path.split(/[?#]/, 1)[0];
  const clean = splitPublicLocale(pathname).path;
  const prefix = workspaceSlug ? `/w/${encodeURIComponent(workspaceSlug)}` : '';
  if (workspaceSlug && clean !== prefix && !clean.startsWith(`${prefix}/`)) return null;
  return workspaceSlug ? clean.slice(prefix.length) || '/' : clean;
}

export function isPromptReturnPath(path: string, workspaceSlug: string | null): boolean {
  const section = returnSection(path, workspaceSlug);
  if (!section) return false;
  if (/^(?:\/|\/explore(?:\/[^/]+)?|\/(?:leaderboard|lab|gems|community|analytics|badges|settings|studio))$/.test(section)) return true;
  return workspaceSlug ? /^\/(?:members|teams|billing)$/.test(section)
    : /^\/(?:accounts|product|pricing|terms|privacy|refunds|contributions|support)$/.test(section);
}

/** Canceling an editor may also return to the prompt that was being edited. */
export function isEditorReturnPath(path: string, workspaceSlug: string | null): boolean {
  if (isPromptReturnPath(path, workspaceSlug)) return true;
  const section = returnSection(path, workspaceSlug);
  return Boolean(section?.startsWith('/prompts/') && PUBLIC_ID.test(section.slice('/prompts/'.length)));
}
