"use client";
import { translate } from "@/lib/translations";

import { workspaceThemeStyle } from '@/lib/workspace-theme';
import { AdaptiveNavigation } from "@/components/axly/AdaptiveNavigation";
import { AppFooter } from '@/components/axly/AppFooter';
import { ProductIntro } from '@/components/axly/ProductIntro';
import { useRouter, usePathname } from 'next/navigation';
import type { PublicPageData } from '@/lib/public-page-data';
import { splitPublicLocale } from '@/lib/public-routes';
import { editorReturnStorageKey, isEditorReturnPath, isPromptReturnPath, promptReturnStorageKey } from '@/lib/prompt-navigation';
import { confirmUnsavedNavigation, useNavigationGuard } from '@/lib/unsaved-navigation';
import { ApiError, readApi } from '@/lib/api-request';
import { getBrowserLanguage } from '@/lib/language';
import { useSessionCache } from '@/components/axly/SessionCache';
import { DismissibleDetails } from '@/components/axly/DismissibleDetails';
import { useDismissiblePopover } from '@/lib/use-dismissible-popover';
import { useAppFeatures } from '@/components/axly/AppFeatures';
import { ApiErrorNotice } from '@/components/axly/ApiErrorNotice';
import { EmailVerificationBanner } from '@/components/axly/EmailVerificationBanner';
import { scopedFetch, currentWorkspaceSlug, workspacePagePath } from '@/lib/workspace-client';


import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  Home as HomeIcon, Compass, Trophy, FlaskConical, Gem, Users, BarChart3, Settings,
  Search, Plus, Bell, LogIn, LogOut, Sun, Moon, Rocket,
  Loader2, Crown, Award, Medal, UsersRound,
} from "lucide-react";
import { BadgeCollectionView, BadgeCelebration } from "@/components/axly/BadgeCollection";
import { StudioView } from "@/components/axly/studio/StudioView";
import { useBadgeCatalog, invalidateBadges } from "@/lib/badge-client";
import type { PublicBadge } from "@/lib/badge-rules";
import { cn } from "@/lib/utils";
import type { Category, Me, Notification, Prompt } from "@/lib/types";
import { useListPage } from '@/lib/use-list-page';
import { PaginationControls } from './PaginationControls';
import type { Pagination } from '@/lib/pagination';
import { useApi } from "@/lib/client";
import { useI18n } from "@/lib/i18n";
import { AxlyLogo, AxlyMascot } from "@/components/axly/AxlyMascot";
import { Button, Card, Avatar, Modal, timeAgo, LangToggle } from "@/components/axly/ui";
import { DashboardView } from "@/components/axly/DashboardView";
import { ExploreView } from "@/components/axly/ExploreView";
import { LeaderboardView } from "@/components/axly/LeaderboardView";
import { MyPromptsView } from "@/components/axly/MyPromptsView";
import { PepitesView } from "@/components/axly/PepitesView";
import { BrowserNotificationToggle, useNotificationPolling } from "@/components/axly/BrowserNotifications";
import { CommunityView } from "@/components/axly/CommunityView";
import { AnalyticsView } from "@/components/axly/AnalyticsView";
import { SettingsView } from "@/components/axly/SettingsView";
import { PromptDetailView } from "@/components/axly/PromptDetail";
import { PromptEditor, FirstPromptCelebration } from "@/components/axly/PromptEditor";
import { AccountsView } from '@/components/axly/AccountsView';
import { WorkspaceSwitcher } from '@/components/axly/WorkspaceSwitcher';
import { WorkspaceAdminView } from '@/components/axly/WorkspaceAdminView';
import type { WorkspaceSummary } from '@/lib/workspace-types';

type ViewKey =
  | "dashboard" | "explore" | "leaderboard" | "mine" | "pepites"
  | "community" | "analytics" | "settings" | "editor" | "badges" | "studio" | "accounts" | "members" | "teams" | "billing";

const VIEW_KEYS: ViewKey[] = [
  "dashboard", "explore", "leaderboard", "mine", "pepites",
  "community", "analytics", "settings", "editor", "badges", "studio", "accounts", "members", "teams", "billing",
];
const ID_RE = /^[0-9a-f-]{36}$/i;

/** Address of each page (English, whatever the interface language). */
const VIEW_PATHS: Record<Exclude<ViewKey, "editor">, string> = {
  dashboard: "/",
  explore: "/explore",
  leaderboard: "/leaderboard",
  mine: "/lab",
  pepites: "/gems",
  community: "/community",
  analytics: "/analytics",
  settings: "/settings",
  badges: "/badges",
  studio: "/studio",
  accounts: "/accounts",
  members: '/members', teams: '/teams', billing: '/billing',
};
const PATH_VIEWS = new Map<string, ViewKey>(
  Object.entries(VIEW_PATHS).filter(([, p]) => p !== "/").map(([v, p]) => [p.slice(1), v as ViewKey]),
);

interface UrlState {
  /** null = a prompt page: keep the section the visitor came from */
  view: ViewKey | null;
  category: string | null;
  prompt: string | null;
  edit: string | null;
}

/** Old addresses (/?view=…&category=…&prompt=…&edit=…), still accepted and rewritten. */
function readLegacyQuery(): UrlState | null {
  const p = new URLSearchParams(window.location.search);
  if (!p.has("view") && !p.has("prompt")) return null;
  const v = p.get("view") as ViewKey | null;
  const prompt = p.get("prompt");
  const edit = p.get("edit");
  return {
    view: v && VIEW_KEYS.includes(v) ? v : "dashboard",
    category: p.get("category"),
    prompt: prompt && ID_RE.test(prompt) ? prompt : null,
    edit: edit && ID_RE.test(edit) ? edit : null,
  };
}

/** Where the visitor is, from the address bar. Unknown addresses fall back to the home page. */
function readUrl(): UrlState {
  const legacy = readLegacyQuery();
  if (legacy) return legacy;
  let parts = splitPublicLocale(window.location.pathname).path.split("/").filter(Boolean).map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  });
  if (parts[0] === 'w' && parts[1]) parts = parts.slice(2);
  const home: UrlState = { view: "dashboard", category: null, prompt: null, edit: null };
  if (parts.length === 0) return home;
  const [first, second, third] = parts;
  if (first === "prompts" && second && ID_RE.test(second)) {
    if (third === "edit") return { view: "editor", category: null, prompt: null, edit: second };
    if (!third) return { view: null, category: null, prompt: second, edit: null };
    return home;
  }
  if (first === "new" && parts.length === 1) return { view: "editor", category: null, prompt: null, edit: null };
  if (first === "explore" && parts.length <= 2) return { view: "explore", category: second ?? null, prompt: null, edit: null };
  const v = PATH_VIEWS.get(first);
  if (v && parts.length === 1) return { view: v, category: null, prompt: null, edit: null };
  return home;
}

/** The address of the current screen. */
function buildPath(view: ViewKey, category: string | null, promptId: string | null, editing: Prompt | null): string {
  if (view === "editor") return workspacePagePath(editing ? `/prompts/${editing.id}/edit` : "/new");
  if (promptId) return workspacePagePath(`/prompts/${promptId}`);
  if (view === "explore" && category) return workspacePagePath(`/explore/${encodeURIComponent(category)}`);
  return workspacePagePath(VIEW_PATHS[view]);
}

const BADGES_NAV = { key: "badges" as ViewKey, fr: translate('fr', "AxlyApp.my.badges"), en: translate('en', "AxlyApp.my.badges"), icon: Award };
const PERSONAL_VIEWS = new Set<string>(['mine', 'pepites', 'badges']);
const isPersonalView = (view: string): view is 'mine' | 'pepites' | 'badges' => PERSONAL_VIEWS.has(view);
const STUDIO_NAV = { key: "studio" as ViewKey, fr: translate('fr', "AxlyApp.badge.studio"), en: translate('en', "AxlyApp.badge.studio"), icon: Medal };
const ANALYTICS_NAV = { key: "analytics" as ViewKey, fr: translate('fr', "AnalyticsView.analytics"), en: translate('en', "AnalyticsView.analytics"), icon: BarChart3 };
const ACCOUNTS_NAV = { key: "accounts" as ViewKey, fr: translate('fr', "AxlyApp.administration"), en: translate('en', "AxlyApp.administration"), icon: UsersRound };
const REPORTS_NAV = { ...ACCOUNTS_NAV, fr: translate('fr','reports.queue'), en: translate('en','reports.queue') };
const MEMBERS_NAV = { key: 'members' as ViewKey, fr: translate('fr', "AxlyApp.members"), en: translate('en', "AxlyApp.members"), icon: UsersRound };

const NAV: { key: ViewKey; fr: string; en: string; icon: React.ElementType }[] = [
  { key: "dashboard", fr: translate('fr', "AxlyApp.home"), en: translate('en', "AxlyApp.home"), icon: HomeIcon },
  { key: "explore", fr: translate('fr', "AxlyApp.explore"), en: translate('en', "AxlyApp.explore"), icon: Compass },
  { key: "leaderboard", fr: translate('fr', "AxlyApp.the.podium"), en: translate('en', "AxlyApp.the.podium"), icon: Trophy },
  { key: "mine", fr: translate('fr', "AxlyApp.the.lab"), en: translate('en', "AxlyApp.the.lab"), icon: FlaskConical },
  { key: "pepites", fr: translate('fr', "AxlyApp.my.gems"), en: translate('en', "AxlyApp.my.gems"), icon: Gem },
  { key: "community", fr: translate('fr', "AxlyApp.the.club"), en: translate('en', "AxlyApp.the.club"), icon: Users },
];

export function AxlyApp({ pageContent, homeIntro, initialPublic, initialWorkspace }: { pageContent?: ReactNode; homeIntro?: ReactNode; initialPublic?: PublicPageData; initialWorkspace?: WorkspaceSummary } = {}) {
  return (
    <>
      <HomeInner pageContent={pageContent} homeIntro={homeIntro} initialPublic={initialPublic} initialWorkspace={initialWorkspace} />
    </>
  );
}

function HomeInner({ pageContent, homeIntro, initialPublic, initialWorkspace }: { pageContent?: ReactNode; homeIntro?: ReactNode; initialPublic?: PublicPageData; initialWorkspace?: WorkspaceSummary }) {
  useNavigationGuard();
  const pathname = usePathname();
  const router = useRouter();
  const sessionCache = useSessionCache();
  const hasPageContent = pageContent !== undefined;
  const { communityOnly, supportEnabled } = useAppFeatures();
  const { t, lang } = useI18n();
  const [view, setView] = useState<ViewKey>(initialPublic?.view === 'explore' ? 'explore' : 'dashboard');
  const [exploreCategory, setExploreCategory] = useState<string | null>(initialPublic?.category ?? null);
  const [openPromptId, setOpenPromptId] = useState<string | null>(initialPublic?.promptId ?? null);
  const [promptFocus, setPromptFocus] = useState<{ target: "reviews" | "comments"; nonce: number } | null>(null);
  const [theme, setTheme] = useState<"dark" | "light">("light");
  const [editingPrompt, setEditingPrompt] = useState<Prompt | null>(null);
  const [editorLoad, setEditorLoad] = useState<{ id: string; loading: boolean; error: string | null } | null>(null);
  const urlReadSequence = useRef(0);
  // where to go back when leaving the editor page
  const [editorReturn, setEditorReturn] = useState<{ view: ViewKey; promptId: string | null }>({ view: "dashboard", promptId: null });
  const [firstPublish, setFirstPublish] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notificationsRef = useDismissiblePopover<HTMLDivElement>(notifOpen, () => setNotifOpen(false));
  const [top3Celebration, setTop3Celebration] = useState(false);
  // true once the address bar has been read, so a refresh keeps the current page
  const [routed, setRouted] = useState(Boolean(initialPublic));
  const [workspaceSlug, setWorkspaceSlug] = useState<string | null>(initialWorkspace?.slug ?? null);
  useEffect(() => setWorkspaceSlug(currentWorkspaceSlug()), []);
  const firstSync = useRef(true);

  const applyUrl = useCallback(async () => {
    const sequence = ++urlReadSequence.current;
    if (hasPageContent) { setRouted(true); return; }
    const u = readUrl();
    if (communityOnly && u.view && ['members', 'teams', 'billing'].includes(u.view)) u.view = 'dashboard';
    let editing: Prompt | null = null;
    if (u.view === "editor" && u.edit) {
      const address = window.location.pathname;
      setEditorLoad({ id: u.edit, loading: true, error: null });
      setView('editor');
      setOpenPromptId(null);
      setRouted(true);
      try {
        const result = await readApi<{ prompt: Prompt }>(scopedFetch, `/api/prompts/${u.edit}`, { cache: 'no-store' });
        if (!result.prompt || result.prompt.id !== u.edit) throw new ApiError(translate(getBrowserLanguage(), 'errors.invalidResponse'), 502);
        editing = result.prompt;
      } catch (error) {
        if (sequence === urlReadSequence.current && window.location.pathname === address) setEditorLoad({ id: u.edit, loading: false, error: error instanceof Error ? error.message : translate(getBrowserLanguage(), 'errors.unavailable') });
        return;
      }
      if (sequence !== urlReadSequence.current || window.location.pathname !== address) return;
    }
    setEditorLoad(null);
    // all at once, so the URL-writing effect never sees a half-applied state
    const nextView = u.view;
    if (nextView) setView(nextView);
    else setView((v) => (v === "editor" ? "dashboard" : v));
    setExploreCategory(u.category);
    setOpenPromptId(u.prompt);
    const focusTarget = window.location.hash.slice(1);
    if (u.prompt && (focusTarget === 'reviews' || focusTarget === 'comments')) setPromptFocus({ target: focusTarget, nonce: Date.now() });
    setEditingPrompt(editing);
    setRouted(true);
  }, [communityOnly, hasPageContent]);

  // refresh and browser back/forward: restore the page from the address bar
  useEffect(() => {
    applyUrl();
    const onPop = () => {
      applyUrl();
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [applyUrl, pathname]);

  // keep the address bar in sync with the current page
  useEffect(() => {
    if (!routed || hasPageContent || view === 'editor' && editorLoad) return;
    let url = buildPath(view, exploreCategory, openPromptId, editingPrompt);
    const current = window.location.pathname + window.location.search;
    const first = firstSync.current;
    firstSync.current = false;
    // Preserve onboarding/payment feedback until the billing panel has mounted.
    const checkout = new URLSearchParams(window.location.search).get('checkout');
    const adminTab = new URLSearchParams(window.location.search).get('tab');
    if (view === 'accounts' && ['users', 'roles', 'history', 'environment', 'mail', 'nicknames', 'organizations', 'contributions', 'reports'].includes(adminTab ?? '')) url += `?tab=${adminTab}`;
    if (first && view === 'billing') {
      const hints = new URLSearchParams();
      if (['complete','canceled','unavailable','embedded'].includes(checkout ?? '')) hints.set('checkout',checkout!);
      if (new URLSearchParams(window.location.search).get('created') === '1') hints.set('created','1');
      if (hints.size) url += `?${hints}`;
    }
    if (url === current) return;
    if (first) window.history.replaceState(window.history.state, "", url);
    else window.history.pushState(null, "", url);
  }, [routed, view, exploreCategory, openPromptId, editingPrompt, editorLoad, hasPageContent]);

  const sessionKey = currentWorkspaceSlug() ?? 'community';
  const meApi = useApi<Me>("/api/me", [sessionKey], sessionCache?.get(sessionKey) ?? null);
  useEffect(() => {
    if (meApi.data?.authenticated === false || meApi.errorStatus === 401) sessionCache?.clear();
    if (meApi.data) sessionCache?.set(sessionKey, meApi.data);
    if (meApi.errorStatus === 401 || meApi.errorStatus === 403) {
      sessionCache?.delete(sessionKey);
      meApi.setData(null);
    }
  }, [meApi.data, meApi.errorStatus, sessionCache, sessionKey]);
  const [notificationPage, setNotificationPage] = useListPage('notifications');
  const notifApi = useApi<{ notifications: Notification[]; pagination?: Pagination; unread?: number }>(`/api/notifications?page=${notificationPage}`);
  const me = meApi.data;
  const identityResolved = me !== null;
  const signedIn = Boolean(me?.authenticated);
  useEffect(() => {
    if (routed && !meApi.loading && !meApi.error && !signedIn && !openPromptId && isPersonalView(view)) {
      const next = workspacePagePath(VIEW_PATHS[view]);
      window.location.replace(`/login?next=${encodeURIComponent(next)}`);
    }
  }, [routed, meApi.loading, meApi.error, signedIn, openPromptId, view]);
  const membershipsApi = useApi<{ workspaces: WorkspaceSummary[] }>(signedIn && !communityOnly ? '/api/workspaces' : null);
  const workspace = membershipsApi.data ? membershipsApi.data.workspaces.find(w => w.slug === workspaceSlug) : initialWorkspace?.slug === workspaceSlug ? initialWorkspace : undefined;
  useEffect(() => {
    const refresh = (event: Event) => { if ((event as CustomEvent<{slug:string}>).detail?.slug === workspaceSlug) void membershipsApi.refresh(); };
    window.addEventListener('axly:workspace-updated',refresh);
    return () => window.removeEventListener('axly:workspace-updated',refresh);
  }, [workspaceSlug,membershipsApi.refresh]);
  const isWorkspace = Boolean(workspaceSlug);
  const dashboardIntro = !isWorkspace ? (homeIntro ?? <ProductIntro />) : undefined;
  const meEmail = me?.email ?? null;
  const role = me?.role ?? null;
  const isAdmin = role === "Administrateur";
  const canModerate = role === "Modérateur" || isAdmin;
  const canStudio = canModerate && (!isWorkspace || (!communityOnly && isAdmin && workspace?.plan_key !== 'starter'));
  const pendingTotal = (me?.pendingCategories ?? 0) + (me?.pendingModels ?? 0);

  // theme bootstrap — warm light playground by default, night dive optional
  useEffect(() => {
    const saved = localStorage.getItem("axly-theme");
    if (saved === "dark") {
      setTheme("dark");
      document.documentElement.classList.add("dark");
    }
  }, []);
  const toggleTheme = useCallback(() => {
    setTheme((current) => {
      const next = current === "dark" ? "light" : "dark";
      document.documentElement.classList.toggle("dark", next === "dark");
      localStorage.setItem("axly-theme", next);
      return next;
    });
  }, []);

  // Ctrl+K command palette
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const navigate = useCallback((v: string, categorySlug?: string) => {
    if (!confirmUnsavedNavigation()) return;
    if (communityOnly && ['members', 'teams', 'billing'].includes(v)) v = 'dashboard';
    if (!signedIn && isPersonalView(v)) {
      window.location.assign(`/login?next=${encodeURIComponent(workspacePagePath(VIEW_PATHS[v]))}`);
      return;
    }
    if (hasPageContent || (!isWorkspace && ['dashboard','explore','leaderboard','community'].includes(v))) { setPaletteOpen(false); router.push(buildPath(v as ViewKey, categorySlug ?? null, null, null)); return; }
    if (v === "explore") setExploreCategory(categorySlug ?? null);
    setView(v as ViewKey);
    setOpenPromptId(null);
    setPaletteOpen(false);
  }, [signedIn, communityOnly, hasPageContent, router, isWorkspace]);

  const openPrompt = useCallback((id: string, target?: "reviews" | "comments") => {
    if (!confirmUnsavedNavigation()) return;
    const source = window.location.pathname + window.location.search;
    const slug = currentWorkspaceSlug();
    if (isPromptReturnPath(source, slug)) {
      try { sessionStorage.setItem(promptReturnStorageKey(id, slug), source); } catch { /* Navigation also works when storage is unavailable. */ }
    }
    if (hasPageContent || !isWorkspace) {
      setPaletteOpen(false);
      setPromptFocus(target ? { target, nonce: Date.now() } : null);
      router.push(workspacePagePath(`/prompts/${id}`) + (target ? `#${target}` : ''));
      return;
    }
    setOpenPromptId(id);
    setPromptFocus(target ? { target, nonce: Date.now() } : null);
    setPaletteOpen(false);
  }, [hasPageContent, router, isWorkspace]);

  const closePrompt = useCallback(() => {
    const slug = currentWorkspaceSlug();
    try {
      const source = sessionStorage.getItem(promptReturnStorageKey(openPromptId ?? '', slug));
      if (source && isPromptReturnPath(source, slug)) { router.push(source); return; }
    } catch { /* Fall back to the current section. */ }
    if (isWorkspace) { setOpenPromptId(null); return; }
    navigate(view, exploreCategory ?? undefined);
  }, [isWorkspace, openPromptId, router, navigate, view, exploreCategory]);

  // live notifications: refresh the bell every 30s + system popups when opted in
  useNotificationPolling({
    signedIn,
    onList: () => { void notifApi.refresh(); void meApi.refresh(); },
    onOpen: async (n) => {
      if (!n.isRead) {
        await scopedFetch("/api/notifications", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ id: n.id }),
        });
        await notifApi.reload();
      }
      if (n.type === "badge" && !n.promptId) navigate("badges");
      else if (n.promptId) openPrompt(n.promptId, n.type === "review" ? "reviews" : n.type === "comment" || n.type === "mention" ? "comments" : undefined);
    },
  });

  const categoriesApi = useApi<{ categories: Category[] }>("/api/stats", [], initialPublic ? { categories: initialPublic.categories } : null);
  const categories = categoriesApi.data?.categories ?? initialPublic?.categories ?? [];

  function signIn() {
    if (!confirmUnsavedNavigation()) return;
    window.location.href = "/api/auth/login";
  }
  function signOut() {
    if (!confirmUnsavedNavigation()) return;
    window.location.href = "/api/auth/logout";
  }

  function openEditor(prompt?: Prompt) {
    if (!confirmUnsavedNavigation()) return;
    const source = window.location.pathname + window.location.search + window.location.hash;
    const slug = currentWorkspaceSlug();
    if (isEditorReturnPath(source, slug)) {
      try { sessionStorage.setItem(editorReturnStorageKey(prompt?.id ?? null, slug), source); } catch { /* Keep the in-memory fallback when storage is unavailable. */ }
    }
    if (hasPageContent) {
      setPaletteOpen(false);
      router.push(workspacePagePath(prompt ? `/prompts/${prompt.id}/edit` : '/new'));
      return;
    }
    setEditingPrompt(prompt ?? null);
    setEditorLoad(null);
    if (view !== "editor") setEditorReturn({ view, promptId: openPromptId });
    setView("editor");
    setOpenPromptId(null);
    setPaletteOpen(false);
    window.scrollTo({ top: 0 });
  }

  function closeEditor() {
    if (!confirmUnsavedNavigation()) return;
    const slug = currentWorkspaceSlug();
    try {
      const source = sessionStorage.getItem(editorReturnStorageKey(editorLoad?.id ?? editingPrompt?.id ?? null, slug));
      if (source && isEditorReturnPath(source, slug)) { router.push(source); return; }
    } catch { /* Keep the in-memory fallback when storage is unavailable. */ }
    setView(editorReturn.view);
    setOpenPromptId(editorReturn.promptId);
    setEditingPrompt(null);
    window.scrollTo({ top: 0 });
  }

  async function reloadAll() {
    await Promise.all([meApi.reload(), notifApi.reload(), categoriesApi.reload()]);
  }

  const unread = notifApi.data?.unread ?? me?.unreadNotifications ?? 0;
  // admins get an extra "Analytique" pill; moderators and admins get the Badge Studio
  const navList = [
    ...NAV.slice(0, 5).filter(n => signedIn || !PERSONAL_VIEWS.has(n.key)),
    ...(signedIn ? [BADGES_NAV] : []),
    ...(isAdmin ? [ANALYTICS_NAV, ...(!isWorkspace ? [ACCOUNTS_NAV] : [])] : []),
    ...(!isAdmin && canModerate && !isWorkspace ? [REPORTS_NAV] : []),
    NAV[5],
    ...(canStudio ? [STUDIO_NAV] : []),
    ...(isWorkspace ? [MEMBERS_NAV] : []),
  ].filter(n => !isWorkspace || workspace?.plan_key !== 'starter' || n.key !== 'analytics').map(n => isWorkspace && n.key === 'explore' ? { ...n, fr: translate('fr', "AxlyApp.internal.library"), en: translate('en', "AxlyApp.internal.library") } : isWorkspace && n.key === 'leaderboard' ? { ...n, fr: translate('fr', "AxlyApp.team.podium"), en: translate('en', "AxlyApp.team.podium") } : n);

  // badge celebration: pop a modal when a fresh "badge" notification arrives
  const { byId: badgeById } = useBadgeCatalog();
  const seenNotifs = useRef<Set<string> | null>(null);
  const [pendingBadgeId, setPendingBadgeId] = useState<string | null>(null);
  const [celebrated, setCelebrated] = useState<PublicBadge | null>(null);
  useEffect(() => {
    const list = notifApi.data?.notifications;
    if (!list) return;
    if (!seenNotifs.current) {
      seenNotifs.current = new Set(list.map((n) => n.id));
      return;
    }
    const fresh = list.filter((n) => !seenNotifs.current!.has(n.id));
    fresh.forEach((n) => seenNotifs.current!.add(n.id));
    const badgeNotif = fresh.find((n) => n.type === "badge" && !n.isRead && n.badgeId);
    if (badgeNotif?.badgeId) {
      invalidateBadges();
      setPendingBadgeId(badgeNotif.badgeId);
    }
  }, [notifApi.data]);
  useEffect(() => {
    if (!pendingBadgeId) return;
    const b = badgeById.get(pendingBadgeId);
    if (!b) return;
    setPendingBadgeId(null);
    // the first prompt already has its own celebration
    if (b.key !== "first_prompt") setCelebrated(b);
  }, [pendingBadgeId, badgeById]);

  return (
    <div className={cn("flex min-h-screen flex-col bg-page font-body text-ink", workspace && "workspace-theme")} style={workspace ? workspaceThemeStyle(workspace.accent) : undefined} data-workspace-theme={workspace?.slug}>
      {/* ---------------- FLOATING HEADER ---------------- */}
      <header className="sticky top-0 z-30 border-b border-line bg-panel/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-[1280px] 2xl:max-w-[1600px] items-center gap-2 px-3 md:px-6 [&>*:not(.flex-1)]:shrink-0">
          <button className="cursor-pointer" onClick={() => navigate("dashboard")} aria-label={t("AxlyApp.axly.home")}>
            <AxlyLogo />
          </button>
          {!identityResolved ? <NavigationPlaceholder error={Boolean(meApi.error)} /> : <>
          {!communityOnly && <WorkspaceSwitcher />}

          <AdaptiveNavigation items={navList.map(item => ({ key: item.key, label: (lang === "fr" ? item.fr : item.en), icon: item.icon }))} activeKey={hasPageContent || openPromptId ? null : view} onNavigate={navigate} />

          {/* global search -> opens palette */}
          <button
            onClick={() => setPaletteOpen(true)}
            className="ml-auto flex h-9 w-9 items-center justify-center rounded-full text-subtle transition-colors hover:bg-[var(--axly-elevated)] hover:text-ink cursor-pointer lg:ml-0"
            aria-label={t("common.search")}
          >
            <Search size={17} />
          </button>

          <div className="flex items-center gap-1">
            <Button size="sm" className={cn("hidden md:inline-flex", isWorkspace && workspace?.role === 'viewer' && "!hidden")} onClick={() => openEditor()}>
              <Plus size={14} /> {t("common.create")}
            </Button>

            <span className="hidden sm:inline-flex"><LangToggle /></span>

            {/* notifications */}
            <div ref={notificationsRef} className="relative">
              <button
                onClick={() => setNotifOpen((o) => !o)}
                className="relative rounded-full p-2 text-subtle hover:bg-[var(--axly-elevated)] hover:text-ink cursor-pointer"
                aria-label={t("AxlyApp.notifications")}
                aria-expanded={notifOpen}
              >
                <Bell size={17} />
                {unread > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[9px] font-bold text-white tabular-nums">
                    {unread}
                  </span>
                )}
              </button>
              {notifOpen && (
                <Card className="absolute right-0 top-11 z-30 w-[320px] overflow-hidden p-0 shadow-xl anim-fade-up">
                  <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
                    <span className="text-[13px] font-semibold text-ink">{t("AxlyApp.notifications")}</span>
                    {signedIn && unread > 0 && (
                      <button
                        className="text-[11px] text-brand hover:underline cursor-pointer"
                        onClick={async () => {
                          await scopedFetch("/api/notifications", {
                            method: "PATCH",
                            headers: { "content-type": "application/json" },
                            body: JSON.stringify({ all: true }),
                          });
                          await Promise.all([notifApi.reload(), meApi.reload()]);
                        }}
                      >
                        {t("AxlyApp.mark.all.read")}
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto">
                    {signedIn && notifApi.error ? <ApiErrorNotice message={notifApi.error} onRetry={notifApi.reload}/> : !signedIn ? (
                      <p className="px-4 py-6 text-center text-[13px] text-subtle">
                        {t("AxlyApp.sign.in.to.receive.notifications")}
                      </p>
                    ) : (notifApi.data?.notifications ?? []).length === 0 ? (
                      <p className="px-4 py-6 text-center text-[13px] text-subtle">
                        {t("AxlyApp.nothing.yet.publish.and.review.to.get.the")}
                      </p>
                    ) : (
                      (notifApi.data?.notifications ?? []).map((n) => (
                        <button
                          key={n.id}
                          onClick={async () => {
                            if (!n.isRead) {
                              await scopedFetch("/api/notifications", {
                                method: "PATCH",
                                headers: { "content-type": "application/json" },
                                body: JSON.stringify({ id: n.id }),
                              });
                              await Promise.all([notifApi.reload(), meApi.reload()]);
                            }
                            if (n.type === "badge" && !n.promptId) navigate("badges");
                            else if (n.promptId) openPrompt(n.promptId, n.type === "review" ? "reviews" : n.type === "comment" || n.type === "mention" ? "comments" : undefined);
                            setNotifOpen(false);
                          }}
                          className={cn(
                            "block w-full border-b border-line px-4 py-3 text-left transition-colors last:border-0 hover:bg-[var(--axly-elevated)] cursor-pointer",
                            !n.isRead && "bg-brand/5",
                          )}
                        >
                          <span className="flex items-center gap-2">
                            {n.type === "top3" ? (
                              <Crown size={14} className="shrink-0 text-[#F4C430]" />
                            ) : n.type === "badge" ? (
                              <Award size={14} className="shrink-0 text-brand" />
                            ) : (
                              <Bell size={13} className="shrink-0 text-subtle" />
                            )}
                            <span className="text-[12.5px] font-medium leading-snug text-ink">{n.title}</span>
                          </span>
                          {n.body && <span className="mt-1 block line-clamp-2 text-[12px] text-subtle">{n.body}</span>}
                          <span className="mt-1 block text-[10px] text-subtle/70">{timeAgo(n.createdAt)}</span>
                        </button>
                      ))
                    )}
                  </div>
                  {signedIn && <PaginationControls pagination={notifApi.data?.pagination} label={t("AxlyApp.notifications")} onPage={setNotificationPage} loading={notifApi.loading} compact />}
                  {signedIn && <BrowserNotificationToggle className="border-t border-line bg-[var(--axly-elevated)]" />}
                </Card>
              )}
            </div>

            {/* theme switch */}
            <button
              onClick={toggleTheme}
              className="rounded-full p-2 text-subtle hover:bg-[var(--axly-elevated)] hover:text-ink cursor-pointer"
              aria-label={t("AxlyApp.toggle.theme")}
              title={t("AxlyApp.toggle.light.dark")}
            >
              {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
            </button>

            {/* settings / account */}
            {signedIn ? (
              <>
              <DismissibleDetails className="group relative">
              <summary
                className="relative cursor-pointer list-none"
                aria-label={t("AxlyApp.account.menu")}
                title={
                  canModerate && pendingTotal > 0
                    ? t("AxlyApp.suggestion.s.to.review.categories.models", { pendingTotal: pendingTotal })
                    : undefined
                }
              >
                <Avatar name={me?.name ?? "?"} color={me?.profile?.color} size={30} />
                {canModerate && pendingTotal > 0 && (
                  <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full border-2 border-panel bg-brand px-1 text-[9px] font-bold leading-none text-white tabular-nums">
                    {pendingTotal}
                  </span>
                )}
              </summary>
              <div className="absolute right-0 top-11 z-50 hidden w-60 rounded-2xl border border-line bg-panel p-2 shadow-xl group-open:block">
                <button onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); navigate('settings'); }} className="block w-full rounded-xl p-3 text-left text-xs font-semibold hover:bg-raised">{t("AxlyApp.account.settings")}</button>
                {isAdmin && !isWorkspace && <a href="/accounts?tab=mail" className="block rounded-xl p-3 text-xs font-semibold hover:bg-raised">{t("AxlyApp.email.administration")}</a>}
                {supportEnabled && <a href="/support" className="block rounded-xl p-3 text-xs font-semibold text-brand hover:bg-raised">☕ {t("AxlyApp.buy.axly.a.coffee")}</a>}
                {supportEnabled && isAdmin && !isWorkspace && <a href="/contributions" className="block rounded-xl p-3 text-xs font-semibold hover:bg-raised">{t("AxlyApp.contribution.administration")}</a>}
              </div>
              </DismissibleDetails>
              <button
                onClick={signOut}
                className="rounded-full p-2 text-subtle hover:bg-[var(--axly-elevated)] hover:text-ink cursor-pointer"
                aria-label={t("AxlyApp.sign.out")}
                title={t("AxlyApp.sign.out")}
              >
                <LogOut size={17} />
              </button>
              </>
            ) : (
              <Button size="sm" variant="outline" onClick={signIn}>
                <LogIn size={13} /> <span className="hidden sm:inline">{t("AxlyApp.sign.in")}</span>
              </Button>
            )}
          </div>
          </>}
        </div>
      </header>

      {/* ---------------- MAIN ---------------- */}
      <main className="mx-auto w-full max-w-[1280px] flex-1 p-4 pb-6 md:p-6 lg:pb-8 lg:p-7">
        {hasPageContent ? pageContent : meApi.error && !initialPublic ? <div className="space-y-6"><ApiErrorNotice message={meApi.error} onRetry={() => Promise.all([meApi.reload(),categoriesApi.reload()])} />{view === 'dashboard' && !openPromptId && dashboardIntro}</div> : <>
        {signedIn && !isWorkspace && me?.emailVerified === false && <EmailVerificationBanner email={me.email} />}
        {isWorkspace && <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line border-l-4 bg-panel px-4 py-3" style={{ borderLeftColor: workspace?.accent ?? '#EB6739' }}><div><p className="text-xs font-bold text-ink">{translate(lang, "components.axly.AxlyApp.axly.teams")}{" "}{workspace?.name ?? workspaceSlug}</p><p className="mt-1 text-[11px] text-subtle">{translate(lang, "components.axly.AxlyApp.private.professional.workspace.never.published.automatically.in.community")}</p></div><a href={`/w/${workspaceSlug}/members`} className="text-xs font-semibold text-brand">{translate(lang, "components.axly.AxlyApp.members.and.settings")}</a></div>}
        {(!routed && !homeIntro) || (!signedIn && !openPromptId && PERSONAL_VIEWS.has(view)) ? (
          <div className="flex justify-center py-24 text-subtle">
            <Loader2 size={20} className="animate-spin" />
          </div>
        ) : view === "editor" ? (
          editorLoad ? (editorLoad.loading ? <div role="status" aria-label={t('common.loading')} className="flex justify-center py-24 text-subtle"><Loader2 size={20} className="animate-spin" /></div> : <div className="space-y-4"><ApiErrorNotice message={editorLoad.error} onRetry={applyUrl} /><Button variant="outline" onClick={closeEditor}>{t('common.back')}</Button></div>) : signedIn && (!isWorkspace || workspace?.role !== 'viewer') ? (
            <PromptEditor
              key={editingPrompt?.id ?? "new"}
              categories={categories}
              editing={editingPrompt}
              onCancel={closeEditor}
              onSaved={async (res) => {
                await reloadAll();
                if (editingPrompt) {
                  const slug = currentWorkspaceSlug();
                  let destination = workspacePagePath(`/prompts/${res.id}`);
                  try {
                    const source = sessionStorage.getItem(editorReturnStorageKey(editingPrompt.id, slug));
                    if (source && isEditorReturnPath(source, slug)) destination = source;
                  } catch { /* The saved prompt remains the fallback destination. */ }
                  router.push(destination);
                  return;
                }
                setEditingPrompt(null);
                if (res.firstPrompt) {
                  setView("mine");
                  setFirstPublish(true);
                } else if (editorReturn.promptId) {
                  setView(editorReturn.view);
                  setOpenPromptId(editorReturn.promptId);
                } else {
                  setView("mine");
                }
                window.scrollTo({ top: 0 });
              }}
            />
          ) : (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-panel p-10 text-center">
              <AxlyMascot variant="sleep" size={96} />
              <h3 className="font-display text-lg font-semibold text-ink">{t("AxlyApp.sign.in.to.create.prompts")}</h3>
              <div className="mt-1 flex gap-2">
                <Button variant="outline" onClick={closeEditor}>{t("AxlyApp.later")}</Button>
                <Button onClick={signIn}>
                  <LogIn size={14} /> {t("AxlyApp.sign.in")}
                </Button>
              </div>
            </div>
          )
        ) : openPromptId ? (
          <PromptDetailView
            key={`${openPromptId}-${lang}`}
            initialPrompt={initialPublic?.promptId === openPromptId ? initialPublic.prompt : undefined}
            promptId={openPromptId}
            focus={promptFocus}
            onBack={closePrompt}
            signedIn={signedIn}
            onSignIn={signIn}
            meEmail={meEmail}
            canModerate={canModerate}
            onEdit={(p) => openEditor(p)}
            onTop3Celebration={() => setTop3Celebration(true)}
          />
        ) : view === "dashboard" ? (
          <DashboardView
            key={`home-${lang}`}
            initialData={initialPublic?.stats}
            afterPodium={dashboardIntro}
            onOpenPrompt={openPrompt}
            onNavigate={navigate}
            onCreate={() => openEditor()}
            me={me}
            signedIn={signedIn}
            onSignIn={signIn}
          />
        ) : view === "explore" ? (
          <ExploreView
            key={`explore-${lang}-${exploreCategory ?? "all"}`}
            initialPrompts={initialPublic?.view === 'explore' ? initialPublic.prompts : undefined}
            onCategoryChange={slug => navigate("explore", slug ?? undefined)}
            onOpenPrompt={openPrompt}
            categories={categories}
            signedIn={signedIn}
            onSignIn={signIn}
            initialCategory={exploreCategory}
          />
        ) : view === "leaderboard" ? (
          <LeaderboardView onOpenPrompt={openPrompt} />
        ) : view === "mine" ? (
          <MyPromptsView
            meEmail={meEmail}
            onEdit={(p) => openEditor(p)}
            onOpenPrompt={openPrompt}
            onChanged={reloadAll}
          />
        ) : view === "pepites" ? (
          <PepitesView
            onOpenPrompt={openPrompt}
            signedIn={signedIn}
            onSignIn={signIn}
            onExplore={() => navigate("explore")}
            onChanged={reloadAll}
          />
        ) : view === "community" ? (
          <CommunityView onOpenPrompt={openPrompt} meEmail={meEmail} />
        ) : view === "analytics" ? (
          <AnalyticsView />
        ) : isWorkspace && (['members','teams','billing','settings'].includes(view)) ? (
          <WorkspaceAdminView key={view} initialTab={view === 'settings' ? 'settings' : view === 'teams' ? 'teams' : view === 'billing' ? 'billing' : 'members'} />
        ) : view === "accounts" ? (
          meApi.loading ? <div className="flex justify-center p-12"><Loader2 className="animate-spin text-brand" size={24} /></div> : canModerate && !isWorkspace ? <AccountsView reportsOnly={!isAdmin}/> : <div className="rounded-2xl border border-line bg-panel p-10 text-center"><h2 className="font-display text-lg font-semibold text-ink">{t("AxlyApp.moderators.and.administrators.only")}</h2><Button className="mt-4" variant="outline" onClick={() => navigate('dashboard')}>{t("AxlyApp.back.to.home")}</Button></div>
        ) : view === "badges" ? (
          <BadgeCollectionView signedIn={signedIn} onSignIn={signIn} />
        ) : view === "studio" ? (
          canStudio ? (
            <StudioView categories={categories} />
          ) : (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-panel p-10 text-center">
              <AxlyMascot variant="curious" size={96} />
              <h3 className="font-display text-lg font-semibold text-ink">{t("AxlyApp.moderators.and.administrators.only")}</h3>
              <p className="max-w-sm text-sm text-subtle">{t("AxlyApp.the.badge.studio.is.available.to.playground.moderators")}</p>
              <Button variant="outline" onClick={() => navigate("badges")}>{t("AxlyApp.see.my.badges")}</Button>
            </div>
          )
        ) : (
          <SettingsView me={me} theme={theme} onToggleTheme={toggleTheme} onReloadMe={meApi.reload} onOpenBadges={() => navigate("badges")} />
        )}
        </>}
      </main>
      <AppFooter signedIn={identityResolved ? signedIn : undefined} />

      {/* ---------------- MOBILE DOCK ---------------- */}
      <div className="axly-dock fixed inset-x-0 bottom-0 z-30 border-t border-line bg-panel/95 backdrop-blur-sm lg:hidden">
        <div className="mx-auto flex max-w-6xl px-2">
          {!identityResolved ? <NavigationPlaceholder dock error={Boolean(meApi.error)} /> :
          <AdaptiveNavigation
            variant="dock"
            mobileIconsOnly={signedIn}
            items={(isAdmin
              ? [...NAV, ANALYTICS_NAV, ...(isWorkspace ? [MEMBERS_NAV] : [ACCOUNTS_NAV])]
              : [...NAV, ...(isWorkspace ? [MEMBERS_NAV] : canModerate ? [REPORTS_NAV] : [])]
            ).filter(item => signedIn || !PERSONAL_VIEWS.has(item.key)).map(item => ({ key: item.key, label: (lang === "fr" ? item.fr : item.en), icon: item.icon }))}
            activeKey={hasPageContent || openPromptId ? null : view}
            onNavigate={navigate}
          />
          }
        </div>
      </div>

      {/* first prompt celebration */}
      <FirstPromptCelebration
        open={firstPublish}
        onClose={() => setFirstPublish(false)}
        onExplore={() => {
          setFirstPublish(false);
          navigate("mine");
        }}
      />

      {/* new badge celebration */}
      <BadgeCelebration
        badge={celebrated}
        onClose={() => setCelebrated(null)}
        onSeeAll={() => {
          setCelebrated(null);
          navigate("badges");
        }}
      />

      {/* Top 3 celebration */}
      <Modal open={top3Celebration} onClose={() => setTop3Celebration(false)}>
        <div className="flex flex-col items-center gap-3 p-8 text-center">
          <AxlyMascot variant="celebrate" size={120} className="anim-float" />
          <h3 className="font-display text-xl font-bold text-ink">
            <span className="inline-flex items-center gap-1.5">
              <Crown size={20} className="text-[#F4C430]" /> {t("AxlyApp.this.prompt.earned.its.trophy")}
            </span>
          </h3>
          <p className="max-w-sm text-sm text-subtle">
            {t("AxlyApp.a.prompt.just.entered.the.playground.podium.real")}
          </p>
          <Button className="mt-1" onClick={() => setTop3Celebration(false)}>{t("AxlyApp.let.s.go")}</Button>
        </div>
      </Modal>

      {/* ---------------- COMMAND PALETTE ---------------- */}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={navigate}
        onOpenPrompt={openPrompt}
        isAdmin={isAdmin}
        canModerate={canModerate}
        canStudio={canStudio}
        onCreate={() => {
          setPaletteOpen(false);
          openEditor();
        }}
        signedIn={signedIn}
      />
    </div>
  );
}

function NavigationPlaceholder({ dock = false, error = false }: { dock?: boolean; error?: boolean }) {
  const { t } = useI18n();
  return <div role="status" aria-label={t(error ? 'errors.unavailable' : 'common.loading')} data-navigation-pending className={cn('flex min-w-0 flex-1 items-center', dock ? 'justify-around gap-2 py-3' : 'gap-3', !error && 'motion-safe:animate-pulse')}>
    {dock ? Array.from({ length: 5 }, (_, index) => <span key={index} aria-hidden="true" className="h-8 w-8 rounded-xl bg-raised" />) : <>
      <span aria-hidden="true" className="hidden h-9 flex-1 rounded-full bg-raised lg:block" />
      <span aria-hidden="true" className="ml-auto h-8 w-20 rounded-full bg-raised" />
      <span aria-hidden="true" className="h-8 w-8 rounded-full bg-raised" />
    </>}
  </div>;
}

// ---------------------------------------------------------------------------
// Command palette (Ctrl+K)
// ---------------------------------------------------------------------------
function CommandPalette({
  open,
  onClose,
  onNavigate,
  onOpenPrompt,
  isAdmin,
  canModerate,
  canStudio,
  onCreate,
  signedIn,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (view: string, categorySlug?: string) => void;
  onOpenPrompt: (id: string) => void;
  isAdmin: boolean;
  canModerate: boolean;
  canStudio: boolean;
  onCreate: () => void;
  signedIn: boolean;
}) {
  const [q, setQ] = useState("");
  const [query,setQuery] = useState('');
  const searchApi=useApi<{prompts:Prompt[]}>(open&&query ? `/api/prompts?search=${encodeURIComponent(query)}` : null);
  const results=(searchApi.data?.prompts??[]).slice(0,6);
  const loading=searchApi.loading;
  const inputRef = useRef<HTMLInputElement>(null);
  const { t, lang } = useI18n();
  const paletteNav = [
    ...NAV,
    BADGES_NAV,
    ...(isAdmin ? [ANALYTICS_NAV, ...(currentWorkspaceSlug() ? [] : [ACCOUNTS_NAV])] : []),
    ...(!isAdmin && canModerate && !currentWorkspaceSlug() ? [REPORTS_NAV] : []),
    ...(currentWorkspaceSlug() ? [MEMBERS_NAV] : []),
    ...(canStudio ? [STUDIO_NAV] : []),
    { key: "settings" as ViewKey, fr: translate('fr', "AxlyApp.settings"), en: translate('en', "AxlyApp.settings"), icon: Settings },
  ];
  const nav = paletteNav.filter(n => signedIn || !PERSONAL_VIEWS.has(n.key)).map((n) => ({ label: (lang === "fr" ? n.fr : n.en), view: n.key, icon: n.icon }));

  useEffect(() => {
    if (open) {
      setQ("");

      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  useEffect(()=>{if(!open||!q.trim()){setQuery('');return;}const timer=setTimeout(()=>setQuery(q.trim()),180);return()=>clearTimeout(timer);},[q,open]);

  if (!open) return null;

  const pages = nav.filter((p) => p.label.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-[12vh]" onClick={onClose}>
      <div
        className="w-full max-w-xl overflow-hidden rounded-3xl border border-line bg-panel shadow-xl anim-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-line px-4 py-3">
          <Search size={16} className="text-subtle" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && onClose()}
            placeholder={t("AxlyApp.type.to.search.prompts.or.jump.to.a")}
            className="flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-subtle"
          />
          <kbd className="rounded border border-line px-1.5 py-0.5 text-[10px] text-subtle">ESC</kbd>
        </div>
        <div className="max-h-[50vh] overflow-y-auto p-2">
          {q.trim() === "" && (
            <>
              <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-subtle">{t("AccountsView.actions")}</p>
              <PaletteItem
                icon={Rocket}
                label={signedIn ? t("AxlyApp.drop.a.new.prompt") : t("AxlyApp.sign.in.to.create.prompts.effb6b")}
                hint="↵"
                onClick={signedIn ? onCreate : () => { window.location.href = "/api/auth/login"; }}
              />
              <p className="px-3 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-wider text-subtle">{t("AxlyApp.jump.to")}</p>
              {pages.map((p) => (
                <PaletteItem key={p.view} icon={p.icon} label={p.label} onClick={() => onNavigate(p.view)} />
              ))}
            </>
          )}
          {q.trim() !== "" && (
            <>
              <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-subtle">{t("AxlyApp.prompts")}</p>
              {loading && (
                <p className="flex items-center justify-center gap-2 py-4 text-[13px] text-subtle">
                  <Loader2 size={14} className="animate-spin" /> {t("AxlyApp.axly.is.digging")}
                </p>
              )}
              {searchApi.error && <ApiErrorNotice message={searchApi.error} onRetry={searchApi.reload}/>}
              {!loading && !searchApi.error && results.length === 0 && (
                <p className="px-3 py-4 text-[13px] text-subtle">{t("AxlyApp.oops.no.gems.for.yet", { q: q })}</p>
              )}
              {results.map((p) => (
                <PaletteItem
                  key={p.id}
                  icon={Compass}
                  label={p.title}
                  hint={p.categoryName}
                  onClick={() => onOpenPrompt(p.id)}
                />
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function PaletteItem({
  icon: Icon,
  label,
  hint,
  onClick,
}: {
  icon: React.ElementType;
  label: string;
  hint?: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13.5px] text-ink transition-colors hover:bg-[var(--axly-elevated)] cursor-pointer"
    >
      <Icon size={15} className="shrink-0 text-brand" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {hint && <span className="shrink-0 text-[11px] text-subtle">{hint}</span>}
    </button>
  );
}
