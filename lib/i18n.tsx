"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { DEFAULT_LANG, LANG_COOKIE, LANG_STORAGE, resolveLanguage, type Lang } from '@/lib/language';
import { dateToIso } from '@/lib/dates';

export { DEFAULT_LANG, LANG_COOKIE, LANG_STORAGE };
export type { Lang };

// Module-level mirror of the current language so non-hook utilities
// (timeAgo, activity translation) can read it synchronously.
let currentLang: Lang = DEFAULT_LANG;
export function getLang(): Lang {
  return currentLang;
}

/**
 * Inline translation helper: t("français", "english").
 * English is the default; an explicit French preference is preserved.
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
  t: (_fr, en) => en,
});

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(DEFAULT_LANG);

  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(LANG_STORAGE); } catch { /* Cookie preference remains available. */ }
    const cookie = document.cookie.match(/(?:^|;\s*)axly-lang=(fr|en)(?:;|$)/)?.[1];
    const next = resolveLanguage(saved === 'fr' || saved === 'en' ? saved : cookie);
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
  const normalized = dateToIso(iso);
  if (!normalized) return '—';
  const diff = Math.max(0, Date.now() - new Date(normalized).getTime());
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
  "published via MCP after confirmation": { fr: "a publié un prompt via un assistant, après confirmation", en: "published via MCP after confirmation" },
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

export function tWorkspaceRole(value: string, lang: Lang = getLang()): string {
  const labels: Record<string, [string, string]> = {
    owner: ['Propriétaire de l’organisation', 'Organization Owner'],
    admin: ['Administrateur de l’organisation', 'Organization Admin'],
    manager: ['Responsable d’équipe', 'Team Manager'],
    contributor: ['Contributeur', 'Contributor'], viewer: ['Lecteur', 'Viewer'],
  };
  return labels[value]?.[lang === 'en' ? 1 : 0] ?? value;
}

export function tVersionNote(value: string, lang: Lang = getLang()): string {
  if (lang === 'en') return value;
  return ({ 'Initial version': 'Version initiale', 'Updated content': 'Contenu modifié',
    'Initial version via MCP': 'Version initiale créée via un assistant',
    'Updated via MCP': 'Contenu modifié via un assistant' } as Record<string, string>)[value] ?? value;
}

export function tWorkspaceAuditAction(value: string, lang: Lang = getLang()): string {
  const labels: Record<string, [string, string]> = {
    'workspace.created': ['Espace de travail créé', 'Workspace created'], invite: ['Collaborateur invité', 'Member invited'],
    'revoke-invitation': ['Invitation révoquée', 'Invitation revoked'], member: ['Accès d’un membre modifié', 'Member access updated'],
    leave: ['Départ de l’organisation', 'Organization left'], team: ['Équipe créée', 'Team created'],
    'team-members': ['Membres d’une équipe modifiés', 'Team members updated'], settings: ['Paramètres modifiés', 'Settings updated'],
    'invitation.accepted': ['Invitation acceptée', 'Invitation accepted'],
    'billing.checkout_closed': ['Session de paiement fermée', 'Checkout closed'],
    'billing.checkout_requested': ['Session de paiement demandée', 'Checkout requested'],
    'subscription.confirmed': ['Abonnement confirmé', 'Subscription confirmed'],
    'community.prompt_imported': ['Prompt public ajouté à la bibliothèque interne', 'Public prompt imported'],
    'community.publication_approved': ['Publication vers Community approuvée', 'Community publication approved'],
    'mcp.create_prompt': ['Brouillon créé via un assistant', 'Draft created through an assistant'],
    'mcp.update_prompt': ['Prompt modifié via un assistant', 'Prompt updated through an assistant'],
    'mcp.publish_prompt': ['Prompt publié via un assistant', 'Prompt published through an assistant'],
  };
  return labels[value]?.[lang === 'en' ? 1 : 0] ?? value;
}

export function tSubscriptionStatus(value: string, lang: Lang = getLang()): string {
  const labels: Record<string, [string, string]> = {
    configuration_pending: ['Configuration en attente', 'Configuration pending'], active: ['Actif', 'Active'],
    trialing: ['Essai en cours', 'Trial in progress'], past_due: ['Paiement à régulariser', 'Payment overdue'],
    canceled: ['Résilié', 'Canceled'], unpaid: ['Non réglé', 'Unpaid'], incomplete: ['Paiement à terminer', 'Incomplete payment'],
    incomplete_expired: ['Paiement expiré', 'Payment expired'], paused: ['Suspendu', 'Paused'],
  };
  return labels[value]?.[lang === 'en' ? 1 : 0] ?? value;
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
