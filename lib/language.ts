export type Lang = 'fr' | 'en';
export const DEFAULT_LANG: Lang = 'en';
export const LANG_COOKIE = 'axly-lang';
export const LANG_STORAGE = 'axly-lang';
export function resolveLanguage(value: unknown): Lang {
  return value === 'fr' || value === 'en' ? value : DEFAULT_LANG;
}
