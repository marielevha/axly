import { DEFAULT_LANG, type Lang } from '@/lib/language';

export const PUBLIC_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const PUBLIC_STATIC_PATHS = ['/', '/explore', '/leaderboard', '/community', '/product', '/pricing', '/terms', '/privacy', '/refunds'] as const;
export const LOCALE_HEADER = 'x-axly-public-language';

export function splitPublicLocale(pathname: string): { lang: Lang | null; path: string } {
  const match = pathname.match(/^\/(en|fr)(?=\/|$)/);
  return { lang: match ? match[1] as Lang : null, path: match ? pathname.slice(match[0].length) || '/' : pathname };
}

export function isPublicPage(path: string): boolean {
  return (PUBLIC_STATIC_PATHS as readonly string[]).includes(path) || /^\/explore\/[^/]+$/.test(path) || /^\/prompts\/[0-9a-f-]{36}$/i.test(path) && PUBLIC_ID.test(path.split('/')[2]);
}

export function localizedPublicPath(path: string, lang: Lang = DEFAULT_LANG): string {
  if (!path.startsWith('/') || path.startsWith('//')) return path;
  const suffixIndex = path.search(/[?#]/);
  const pathname = suffixIndex < 0 ? path : path.slice(0, suffixIndex);
  const suffix = suffixIndex < 0 ? '' : path.slice(suffixIndex);
  const { path: clean } = splitPublicLocale(pathname);
  return isPublicPage(clean) ? `/${lang}${clean === '/' ? '' : clean}${suffix}` : path;
}

export function isKnownPrivatePage(path: string): boolean {
  return /^\/(?:lab|gems|badges|analytics|settings|new|studio|accounts|members|teams|billing|email-admin|contributions|support(?:\/thanks)?|teams\/create|paddle-checkout|login|register|forgot-password|reset-password|verify-email|unavailable|oauth\/authorize|mail\/unsubscribe)\/?$/.test(path)
    || /^\/prompts\/[0-9a-f-]{36}\/edit$/.test(path)
    || /^\/(?:invite\/[^/]+|mcp\/confirm\/[^/]+|uploads\/[^/]+|w\/[^/]+(?:\/.*)?)$/.test(path);
}

export function isWorkspaceAppPath(parts: string[]): boolean {
  if (!parts.length) return true;
  if (parts[0] === 'explore') return parts.length <= 2;
  if (parts[0] === 'prompts') return parts.length >= 2 && PUBLIC_ID.test(parts[1]) && (parts.length === 2 || parts.length === 3 && parts[2] === 'edit');
  return parts.length === 1 && ['leaderboard', 'community', 'lab', 'gems', 'badges', 'analytics', 'settings', 'new', 'studio', 'members', 'teams', 'billing'].includes(parts[0]);
}
