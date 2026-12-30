"use client";
import { translate, type MessageKey, type MessageParams } from "@/lib/translations";


import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { DEFAULT_LANG, LANG_COOKIE, LANG_STORAGE, resolveLanguage, type Lang } from '@/lib/language';
import { dateToIso } from '@/lib/dates';
import { useRouter } from 'next/navigation';
import { isPublicPage, localizedPublicPath, splitPublicLocale } from '@/lib/public-routes';

export { DEFAULT_LANG, LANG_COOKIE, LANG_STORAGE };
export type { Lang };

// Module-level mirror of the current language so non-hook utilities
// (timeAgo, activity translation) can read it synchronously.
let currentLang: Lang = DEFAULT_LANG;
export function getLang(): Lang {
  return currentLang;
}

/** Translate a catalog key using the current browser language. */
export function t(key: MessageKey, params?: MessageParams): string {
  return translate(getLang(), key, params);
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------
interface I18nCtx {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: MessageKey, params?: MessageParams) => string;
}

const Ctx = createContext<I18nCtx>({
  lang: DEFAULT_LANG,
  setLang: () => undefined,
  t: (key, params) => translate(DEFAULT_LANG, key, params),
});

export function LangProvider({ children, initialLang = DEFAULT_LANG }: { children: ReactNode; initialLang?: Lang }) {
  const router = useRouter();
  const [lang, setLangState] = useState<Lang>(initialLang);

  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(LANG_STORAGE); } catch { /* Cookie preference remains available. */ }
    const cookie = document.cookie.match(/(?:^|;\s*)axly-lang=(fr|en)(?:;|$)/)?.[1];
    const next = splitPublicLocale(window.location.pathname).lang ?? resolveLanguage(saved === 'fr' || saved === 'en' ? saved : cookie);
    currentLang = next;
    setLangState(next);
    document.documentElement.lang = next === "en" ? "en" : "fr";
    document.cookie = `${LANG_COOKIE}=${next};path=/;max-age=31536000;samesite=lax`;
    const onPop = () => {
      const locale = splitPublicLocale(window.location.pathname).lang;
      if (locale) {
        currentLang = locale; setLangState(locale); document.documentElement.lang = locale;
        document.cookie = `${LANG_COOKIE}=${locale};path=/;max-age=31536000;samesite=lax`;
        try { localStorage.setItem(LANG_STORAGE, locale); } catch { /* Preference remains in the cookie. */ }
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const setLang = useCallback((l: Lang) => {
    currentLang = l;
    setLangState(l);
    try { localStorage.setItem(LANG_STORAGE, l); } catch { /* Cookie preference remains available. */ }
    document.documentElement.lang = l === "en" ? "en" : "fr";
    document.cookie = `${LANG_COOKIE}=${l};path=/;max-age=31536000;samesite=lax`;
    const current = splitPublicLocale(window.location.pathname);
    if (isPublicPage(current.path)) router.push(localizedPublicPath(current.path, l) + window.location.search + window.location.hash);
  }, [router]);

  const tr = useCallback((key: MessageKey, params?: MessageParams) => translate(lang, key, params), [lang]);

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
  const mins = Math.floor(Math.max(0, Date.now() - new Date(normalized).getTime()) / 60000);
  if (mins < 1) return translate(lang, "time.just.now");
  if (mins < 60) return translate(lang, "time.minutes", { count: mins });
  const hours = Math.floor(mins / 60);
  if (hours < 24) return translate(lang, "time.hours", { count: hours });
  const days = Math.floor(hours / 24);
  if (days < 30) return translate(lang, "time.days", { count: days });
  const months = Math.floor(days / 30);
  if (months < 12) return translate(lang, "time.months", { count: months });
  const years = Math.floor(months / 12);
  return translate(lang, years === 1 ? "time.years.one" : "time.years.other", { count: years });
}

// ---------------------------------------------------------------------------
// Activity feed translation — activities are stored with canonical English
// details (seeded + live data alike); we map them to the active language.
// ---------------------------------------------------------------------------
const ACTIVITY_MAP: Record<string, { fr: string; en: string }> = {
  "published a new prompt": { fr: translate('fr', "i18n.published.a.new.prompt"), en: translate('en', "i18n.published.a.new.prompt") },
  "published via MCP after confirmation": { fr: translate('fr', "i18n.published.via.mcp.after.confirmation"), en: translate('en', "i18n.published.via.mcp.after.confirmation") },
  "copied this prompt": { fr: translate('fr', "i18n.copied.this.prompt"), en: translate('en', "i18n.copied.this.prompt") },
  "saved a prompt to favorites": { fr: translate('fr', "i18n.saved.a.prompt.to.favorites"), en: translate('en', "i18n.saved.a.prompt.to.favorites") },
  "commented on a prompt": { fr: translate('fr', "i18n.commented.on.a.prompt"), en: translate('en', "i18n.commented.on.a.prompt") },
  "replied to a comment": { fr: translate('fr', "i18n.replied.to.a.comment"), en: translate('en', "i18n.replied.to.a.comment") },
  "reached the Top 3": { fr: translate('fr', "i18n.reached.the.top.3"), en: translate('en', "i18n.reached.the.top.3") },
  "created a shared collection": { fr: translate('fr', "i18n.created.a.shared.collection"), en: translate('en', "i18n.created.a.shared.collection") },
  "created a private collection": { fr: translate('fr', "i18n.created.a.private.collection"), en: translate('en', "i18n.created.a.private.collection") },
};

export function tActivity(detail: string, lang: Lang = getLang()): string {
  const rated = detail.match(/^rated it (\d)\/5$/);
  if (rated) {
    return translate(lang, "activity.rated.it.5", { rating: rated[1] });
  }
  const entry = ACTIVITY_MAP[detail];
  if (entry) return lang === "en" ? entry.en : entry.fr;
  return detail;
}

// ---------------------------------------------------------------------------
// Canonical enum values (stored in DB) → localized display
// ---------------------------------------------------------------------------
const DIFFICULTY_MAP: Record<string, string> = {
  Beginner: translate('fr', "difficulty.beginner"),
  Intermediate: translate('fr', "difficulty.intermediate"),
  Advanced: translate('fr', "difficulty.advanced"),
};

export function tDifficulty(value: string, lang: Lang = getLang()): string {
  if (lang === "en") return value;
  return DIFFICULTY_MAP[value] ?? value;
}

export function tModel(value: string, lang: Lang = getLang()): string {
  if (lang === "en") return value;
  return value === "Any model" ? translate(lang, "models.any.model") : value;
}

export function tWorkspaceRole(value: string, lang: Lang = getLang()): string {
  const labels: Record<string, [string, string]> = {
    owner: [translate('fr', "lib.i18n.organization.owner"), translate('en', "lib.i18n.organization.owner")],
    admin: [translate('fr', "lib.i18n.organization.admin"), translate('en', "lib.i18n.organization.admin")],
    manager: [translate('fr', "lib.i18n.team.manager"), translate('en', "lib.i18n.team.manager")],
    contributor: [translate('fr', "lib.i18n.contributor"), translate('en', "lib.i18n.contributor")], viewer: [translate('fr', "lib.i18n.viewer"), translate('en', "lib.i18n.viewer")],
  };
  return labels[value]?.[lang === 'en' ? 1 : 0] ?? value;
}

export function tVersionNote(value: string, lang: Lang = getLang()): string {
  // Keep stored provenance intact; system notes use the same user-facing labels.
  if (value === 'Initial version' || value === 'Initial version via MCP') return translate(lang, 'versionNotes.initial');
  if (value === 'Updated content' || value === 'Updated via MCP') return translate(lang, 'versionNotes.updated');
  return value;
}

export function tWorkspaceAuditAction(value: string, lang: Lang = getLang()): string {
  const labels: Record<string, [string, string]> = {
    'workspace.created': [translate('fr', "lib.i18n.workspace.created"), translate('en', "lib.i18n.workspace.created")], invite: [translate('fr', "lib.i18n.member.invited"), translate('en', "lib.i18n.member.invited")],
    'revoke-invitation': [translate('fr', "lib.i18n.invitation.revoked"), translate('en', "lib.i18n.invitation.revoked")], member: [translate('fr', "lib.i18n.member.access.updated"), translate('en', "lib.i18n.member.access.updated")],
    leave: [translate('fr', "lib.i18n.organization.left"), translate('en', "lib.i18n.organization.left")], team: [translate('fr', "lib.i18n.team.created"), translate('en', "lib.i18n.team.created")],
    'team-members': [translate('fr', "lib.i18n.team.members.updated"), translate('en', "lib.i18n.team.members.updated")], settings: [translate('fr', "lib.i18n.settings.updated"), translate('en', "lib.i18n.settings.updated")],
    'invitation.accepted': [translate('fr', "lib.i18n.invitation.accepted"), translate('en', "lib.i18n.invitation.accepted")],
    'billing.checkout_closed': [translate('fr', "lib.i18n.checkout.closed"), translate('en', "lib.i18n.checkout.closed")],
    'billing.checkout_requested': [translate('fr', "lib.i18n.checkout.requested"), translate('en', "lib.i18n.checkout.requested")],
    'subscription.confirmed': [translate('fr', "lib.i18n.subscription.confirmed"), translate('en', "lib.i18n.subscription.confirmed")],
    'community.prompt_imported': [translate('fr', "lib.i18n.public.prompt.imported"), translate('en', "lib.i18n.public.prompt.imported")],
    'community.publication_approved': [translate('fr', "lib.i18n.community.publication.approved"), translate('en', "lib.i18n.community.publication.approved")],
    'mcp.create_prompt': [translate('fr', "lib.i18n.draft.created.through.an.assistant"), translate('en', "lib.i18n.draft.created.through.an.assistant")],
    'mcp.update_prompt': [translate('fr', "lib.i18n.prompt.updated.through.an.assistant"), translate('en', "lib.i18n.prompt.updated.through.an.assistant")],
    'mcp.publish_prompt': [translate('fr', "lib.i18n.prompt.published.through.an.assistant"), translate('en', "lib.i18n.prompt.published.through.an.assistant")],
  };
  return labels[value]?.[lang === 'en' ? 1 : 0] ?? value;
}

export function tSubscriptionStatus(value: string, lang: Lang = getLang()): string {
  const labels: Record<string, [string, string]> = {
    configuration_pending: [translate('fr', "lib.i18n.configuration.pending"), translate('en', "lib.i18n.configuration.pending")], active: [translate('fr', "AccountsView.active.54e81f"), translate('en', "AccountsView.active.54e81f")],
    trialing: [translate('fr', "lib.i18n.trial.in.progress"), translate('en', "lib.i18n.trial.in.progress")], past_due: [translate('fr', "lib.i18n.payment.overdue"), translate('en', "lib.i18n.payment.overdue")],
    canceled: [translate('fr', "lib.i18n.canceled"), translate('en', "lib.i18n.canceled")], unpaid: [translate('fr', "lib.i18n.unpaid"), translate('en', "lib.i18n.unpaid")], incomplete: [translate('fr', "lib.i18n.incomplete.payment"), translate('en', "lib.i18n.incomplete.payment")],
    incomplete_expired: [translate('fr', "lib.i18n.payment.expired"), translate('en', "lib.i18n.payment.expired")], paused: [translate('fr', "lib.i18n.paused"), translate('en', "lib.i18n.paused")],
  };
  return labels[value]?.[lang === 'en' ? 1 : 0] ?? value;
}

// ---------------------------------------------------------------------------
// Badge localization (canonical labels live in lib/types.ts BADGES)
// ---------------------------------------------------------------------------
const BADGE_FR: Record<string, { label: string; description: string }> = {
  first_prompt: { label: translate('fr', "badges.first.prompt"), description: translate('fr', "badges.published.a.first.prompt.to.the.hub") },
  top_contributor: { label: translate('fr', "badges.top.contributor"), description: translate('fr', "badges.published.5.or.more.prompts") },
  community_favorite: { label: translate('fr', "badges.community.favorite"), description: translate('fr', "badges.received.10.or.more.reviews") },
  top3_winner: { label: translate('fr', "mail.top.3.winner"), description: translate('fr', "badges.one.of.their.prompts.reached.the.top.3") },
  knowledge_builder: { label: translate('fr', "badges.knowledge.builder"), description: translate('fr', "badges.wrote.5.or.more.comments.and.reviews") },
};

export function tBadge(badgeKey: string, lang: Lang = getLang()): { label: string; description: string } | null {
  if (lang === "en") return null;
  return BADGE_FR[badgeKey] ?? null;
}
