export type Lang = 'fr' | 'en';
export const DEFAULT_LANG: Lang = 'en';
export const LANG_COOKIE = 'axly-lang';
export const LANG_STORAGE = 'axly-lang';
export function resolveLanguage(value: unknown): Lang {
  return value === 'fr' || value === 'en' ? value : DEFAULT_LANG;
}

/** Non-React browser utilities use the same saved preference as the provider. */
export function getBrowserLanguage(): Lang {
  if (typeof document === 'undefined') return DEFAULT_LANG;
  const locale = window.location.pathname.match(/^\/(fr|en)(?:\/|$)/)?.[1];
  if (locale) return locale as Lang;
  try {
    const saved = localStorage.getItem(LANG_STORAGE);
    if (saved === 'fr' || saved === 'en') return saved;
  } catch { /* The cookie still works when storage is disabled. */ }
  return resolveLanguage(document.cookie.match(/(?:^|;\s*)axly-lang=(fr|en)(?:;|$)/)?.[1]);
}
