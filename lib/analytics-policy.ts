import { PUBLIC_ID, splitPublicLocale } from './public-routes';

export const ANALYTICS_CONSENT_KEY = 'axly:analytics-consent:v1';
export const ANALYTICS_CONSENT_DAYS = 180;
export type AnalyticsConsent = 'granted' | 'denied';
export interface AnalyticsPage { path: string; title: string; language: 'en' | 'fr' }
const titles: Record<string, string> = { '/': 'Axly Community', '/explore': 'Axly Explore', '/leaderboard': 'Axly Podium', '/community': 'Axly Club', '/product': 'Axly Product', '/pricing': 'Axly Pricing', '/terms': 'Axly Terms', '/privacy': 'Axly Privacy', '/refunds': 'Axly Refunds', '/login': 'Axly Sign in', '/register': 'Axly Register' };

/** Never use document.title, query parameters, fragments, category names or prompt IDs. */
export function analyticsPage(pathname: string, publicPrompt = false, fallbackLanguage: 'en' | 'fr' = 'en'): AnalyticsPage | null {
  if (!pathname.startsWith('/') || pathname.startsWith('//') || /[\\\u0000-\u001f\u007f]/.test(pathname)) return null;
  const { path, lang } = splitPublicLocale(pathname.split(/[?#]/, 1)[0]);
  const language = lang ?? fallbackLanguage;
  let clean = path;
  if (/^\/explore\/[^/]+$/.test(path)) clean = '/explore';
  if (publicPrompt && path.startsWith('/prompts/') && PUBLIC_ID.test(path.slice('/prompts/'.length))) return { path: `/${language}/prompts`, title: 'Axly Public Prompt', language };
  if (!Object.hasOwn(titles, clean)) return null;
  return { path: ['login','register'].includes(clean.slice(1)) ? clean : `/${language}${clean === '/' ? '' : clean}`, title: titles[clean], language };
}

export function isAnalyticsPublicPrompt(prompt: { contentScope?: string; organizationId?: string | null; status?: string; visibility?: string } | null | undefined): boolean {
  return Boolean(prompt && prompt.contentScope === 'community' && !prompt.organizationId && prompt.status === 'published' && prompt.visibility === 'team');
}

export function readAnalyticsConsent(raw: string | null, now = Date.now()): AnalyticsConsent | null {
  try {
    const saved = JSON.parse(raw ?? 'null');
    if (saved?.version === 1 && ['granted','denied'].includes(saved.choice) && typeof saved.expiresAt === 'number' && saved.expiresAt > now && saved.expiresAt <= now + (ANALYTICS_CONSENT_DAYS + 1) * 86400000) return saved.choice;
  } catch { /* Corrupt or outdated preferences mean no consent. */ }
  return null;
}
