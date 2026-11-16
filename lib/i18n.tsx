"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

export type Lang = "fr" | "en";
export const DEFAULT_LANG: Lang = "fr";
export const LANG_COOKIE = "axly-lang";
export const LANG_STORAGE = "axly-lang";

// Module-level mirror of the current language so non-hook utilities
// (timeAgo, activity translation) can read it synchronously.
let currentLang: Lang = DEFAULT_LANG;
export function getLang(): Lang {
  return currentLang;
}

/**
 * Inline translation helper: t("français", "english").
 * French is the default and authoritative copy; English is the fallback.
 */
export function t(fr: string, en: string): string {
  return getLang() === "en" ? en : fr;
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------
interface I18nCtx {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (fr: string, en: string) => string;
}

const Ctx = createContext<I18nCtx>({
  lang: DEFAULT_LANG,
  setLang: () => undefined,
  t: (fr) => fr,
});

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(DEFAULT_LANG);

  useEffect(() => {
    const saved = localStorage.getItem(LANG_STORAGE);
    const next: Lang = saved === "en" ? "en" : "fr";
    currentLang = next;
    setLangState(next);
    document.documentElement.lang = next === "en" ? "en" : "fr";
    document.cookie = `${LANG_COOKIE}=${next};path=/;max-age=31536000;samesite=lax`;
  }, []);

  const setLang = useCallback((l: Lang) => {
    currentLang = l;
    setLangState(l);
    localStorage.setItem(LANG_STORAGE, l);
    document.documentElement.lang = l === "en" ? "en" : "fr";
    document.cookie = `${LANG_COOKIE}=${l};path=/;max-age=31536000;samesite=lax`;
  }, []);

  const tr = useCallback((fr: string, en: string) => (lang === "en" ? en : fr), [lang]);

  return <Ctx.Provider value={{ lang, setLang, t: tr }}>{children}</Ctx.Provider>;
}

export function useI18n(): I18nCtx {
  return useContext(Ctx);
}

// ---------------------------------------------------------------------------
// Relative time (shared with ui.tsx timeAgo)
// ---------------------------------------------------------------------------
export function timeAgoTranslated(iso: string, lang: Lang = getLang()): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (lang === "en") {
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days}d ago`;
    const months = Math.floor(days / 30);
    if (months < 12) return `${months}mo ago`;
    return `${Math.floor(months / 12)}y ago`;
  }
  if (mins < 1) return "à l'instant";
  if (mins < 60) return `il y a ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `il y a ${days} j`;
  const months = Math.floor(days / 30);
  if (months < 12) return `il y a ${months} mois`;
  return `il y a ${Math.floor(months / 12)} an${Math.floor(months / 12) > 1 ? "s" : ""}`;
}

// ---------------------------------------------------------------------------
// Activity feed translation — activities are stored with canonical English
// details (seeded + live data alike); we map them to the active language.
// ---------------------------------------------------------------------------
const ACTIVITY_MAP: Record<string, { fr: string; en: string }> = {
  "published a new prompt": { fr: "a publié un nouveau prompt", en: "published a new prompt" },
  "copied this prompt": { fr: "a copié ce prompt", en: "copied this prompt" },
  "saved a prompt to favorites": { fr: "a ajouté un prompt à ses favoris", en: "saved a prompt to favorites" },
  "commented on a prompt": { fr: "a commenté un prompt", en: "commented on a prompt" },
  "replied to a comment": { fr: "a répondu à un commentaire", en: "replied to a comment" },
  "reached the Top 3": { fr: "est entré dans le Top 3", en: "reached the Top 3" },
  "created a shared collection": { fr: "a créé une collection partagée", en: "created a shared collection" },
  "created a private collection": { fr: "a créé une collection privée", en: "created a private collection" },
};

export function tActivity(detail: string, lang: Lang = getLang()): string {
  const rated = detail.match(/^rated it (\d)\/5$/);
  if (rated) {
    return lang === "en" ? detail : `a noté ${rated[1]}/5`;
  }
  const entry = ACTIVITY_MAP[detail];
  if (entry) return lang === "en" ? entry.en : entry.fr;
  return detail;
}

// ---------------------------------------------------------------------------
// Canonical enum values (stored in DB) → localized display
// ---------------------------------------------------------------------------
const DIFFICULTY_MAP: Record<string, string> = {
  Beginner: "Débutant",
  Intermediate: "Intermédiaire",
  Advanced: "Avancé",
};

export function tDifficulty(value: string, lang: Lang = getLang()): string {
  if (lang === "en") return value;
  return DIFFICULTY_MAP[value] ?? value;
}

export function tModel(value: string, lang: Lang = getLang()): string {
  if (lang === "en") return value;
  return value === "Any model" ? "Tous modèles" : value;
}

// ---------------------------------------------------------------------------
// Badge localization (canonical labels live in lib/types.ts BADGES)
// ---------------------------------------------------------------------------
const BADGE_FR: Record<string, { label: string; description: string }> = {
  first_prompt: { label: "Premier Prompt", description: "A publié un premier prompt dans le hub" },
  top_contributor: { label: "Contributeur d'élite", description: "A publié 5 prompts ou plus" },
  community_favorite: { label: "Favori de la communauté", description: "A reçu 10 avis ou plus" },
  top3_winner: { label: "Vainqueur du Top 3", description: "Un de ses prompts a atteint le Top 3" },
  knowledge_builder: { label: "Bâtisseur de savoir", description: "A écrit 5 commentaires et avis ou plus" },
};

export function tBadge(badgeKey: string, lang: Lang = getLang()): { label: string; description: string } | null {
  if (lang === "en") return null;
  return BADGE_FR[badgeKey] ?? null;
}
