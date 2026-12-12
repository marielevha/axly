import en from './en.json';
import fr from './fr.json';
import { DEFAULT_LANG, type Lang } from '@/lib/language';

export type MessageKey = keyof typeof en;
export type MessageParams = Record<string, unknown>;
export const catalogs = { en, fr };

/** Shared by browser, server routes, workers and email templates. */
export function translate(lang: Lang | undefined, key: MessageKey, params: MessageParams = {}): string {
  const template = catalogs[lang ?? DEFAULT_LANG]?.[key] ?? catalogs[DEFAULT_LANG][key];
  if (typeof template !== 'string') throw new Error(`Unknown translation key: ${key}`);
  return template.replace(/\{\{([^{}]*)\}\}|\{([a-zA-Z][a-zA-Z0-9_]*)\}/g, (_match, literal: string | undefined, name: string) => {
    if (literal !== undefined) return `{${literal}}`;
    if (!Object.hasOwn(params, name)) throw new Error(`Missing translation parameter: ${key}.${name}`);
    const value = params[name];
    // Locale-specific formatting (dates, durations, canonical enum labels).
    if (value && typeof value === 'object' && Object.hasOwn(value, 'fr') && Object.hasOwn(value, 'en')) {
      return String((value as Record<Lang, unknown>)[lang ?? DEFAULT_LANG]);
    }
    return String(value);
  });
}
