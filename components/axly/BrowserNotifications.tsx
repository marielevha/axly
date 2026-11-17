"use client";
import { scopedFetch, scopedApiPath } from '@/lib/workspace-client';


import { useCallback, useEffect, useRef, useState } from "react";
import { BellRing, BellOff, Loader2 } from "lucide-react";
import type { Notification as AppNotification } from "@/lib/types";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Fallback check, in case the live stream is interrupted. */
const POLL_MS = 60_000;
const PREF_KEY = "axly-browser-notif";
const PREF_EVENT = "axly-browser-notif-change";

type PermissionState = "unsupported" | "default" | "granted" | "denied";

function readPermission(): PermissionState {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return window.Notification.permission as PermissionState;
}

function readEnabled(): boolean {
  try {
    return localStorage.getItem(PREF_KEY) === "on";
  } catch {
    return false;
  }
}

/**
 * Keeps the bell live: the server pushes a "change" event (SSE) the moment a
 * notification arrives; a 60s check and a refresh on tab focus act as a safety net.
 * New unread notifications pop up as system notifications when opted in and hidden.
 */
export function useNotificationPolling({
  signedIn,
  onList,
  onOpen,
}: {
  signedIn: boolean;
  onList: (list: AppNotification[]) => void;
  onOpen: (n: AppNotification) => void;
}) {
  const seen = useRef<Set<string> | null>(null);
  const onListRef = useRef(onList);
  const onOpenRef = useRef(onOpen);
  onListRef.current = onList;
  onOpenRef.current = onOpen;

  const poll = useCallback(async () => {
    try {
      const res = await scopedFetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { notifications: AppNotification[] };
      const list = data.notifications ?? [];
      onListRef.current(list);

      // first fetch: remember what already exists, never pop up old items
      if (!seen.current) {
        seen.current = new Set(list.map((n) => n.id));
        return;
      }
      const fresh = list.filter((n) => !n.isRead && !seen.current!.has(n.id));
      fresh.forEach((n) => seen.current!.add(n.id));

      if (fresh.length === 0 || !readEnabled() || readPermission() !== "granted" || !document.hidden) return;
      showSystemNotifications(fresh, (n) => onOpenRef.current(n));
    } catch {
      /* offline — try again next tick */
    }
  }, []);

  useEffect(() => {
    if (!signedIn) {
      seen.current = null;
      return;
    }
    poll();

    // real time: the server pushes a "change" event the moment something happens
    let source: EventSource | null = null;
    if ("EventSource" in window) {
      source = new EventSource(scopedApiPath("/api/notifications/stream"));
      source.addEventListener("change", () => poll());
      // after a reconnection, catch up on anything missed while disconnected
      source.addEventListener("ready", () => {
        if (seen.current) poll();
      });
    }

    // safety net if the live connection is cut by a proxy or the network
    const timer = window.setInterval(poll, POLL_MS);
    const onVisible = () => {
      if (!document.hidden) poll();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      source?.close();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [signedIn, poll]);
}

function showSystemNotifications(fresh: AppNotification[], onOpen: (n: AppNotification) => void) {
  // a burst is grouped into one summary to avoid spamming the desktop
  const items = fresh.length > 3 ? [] : fresh;
  try {
    for (const n of items) {
      const sys = new window.Notification(n.title, {
        body: n.body || undefined,
        tag: `axly-${n.id}`,
        icon: "/axly-notif.svg",
      });
      sys.onclick = () => {
        window.focus();
        onOpen(n);
        sys.close();
      };
    }
    if (fresh.length > 3) {
      const fr = (document.documentElement.lang || "fr").startsWith("fr");
      const sys = new window.Notification("Axly", {
        body: fr ? `${fresh.length} nouvelles notifications vous attendent.` : `${fresh.length} new notifications are waiting for you.`,
        tag: "axly-summary",
        icon: "/axly-notif.svg",
      });
      sys.onclick = () => {
        window.focus();
        sys.close();
      };
    }
  } catch {
    /* some browsers (mobile) only allow notifications from a service worker */
  }
}

/** Opt-in / opt-out control shown at the bottom of the notifications panel. */
export function BrowserNotificationToggle({ className }: { className?: string }) {
  const { t } = useI18n();
  const [permission, setPermission] = useState<PermissionState>("default");
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [blockedHint, setBlockedHint] = useState(false);

  useEffect(() => {
    setPermission(readPermission());
    setEnabled(readEnabled());
    const sync = () => {
      setPermission(readPermission());
      setEnabled(readEnabled());
    };
    window.addEventListener(PREF_EVENT, sync);
    return () => window.removeEventListener(PREF_EVENT, sync);
  }, []);

  function save(on: boolean) {
    try {
      localStorage.setItem(PREF_KEY, on ? "on" : "off");
    } catch {
      /* private mode */
    }
    setEnabled(on);
    window.dispatchEvent(new Event(PREF_EVENT));
  }

  async function enable() {
    setBlockedHint(false);
    if (permission === "granted") {
      save(true);
      return;
    }
    setBusy(true);
    try {
      const result = (await window.Notification.requestPermission()) as PermissionState;
      setPermission(result);
      if (result === "granted") {
        save(true);
        try {
          new window.Notification(t("Notifications activées", "Notifications enabled"), {
            body: t(
              "Vous serez prévenu ici quand l'onglet Axly est en arrière-plan.",
              "You'll be alerted here while the Axly tab is in the background.",
            ),
            icon: "/axly-notif.svg",
            tag: "axly-enabled",
          });
        } catch {
          /* ignore */
        }
      } else {
        setBlockedHint(true);
      }
    } catch {
      setBlockedHint(true);
    } finally {
      setBusy(false);
    }
  }

  if (permission === "unsupported") {
    return (
      <p className={cn("px-4 py-2.5 text-[11px] text-subtle", className)}>
        {t("Votre navigateur ne prend pas en charge les notifications.", "Your browser does not support notifications.")}
      </p>
    );
  }

  const active = enabled && permission === "granted";

  return (
    <div className={cn("px-4 py-2.5", className)}>
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2 text-[12px] text-ink">
          {active ? <BellRing size={14} className="shrink-0 text-brand" /> : <BellOff size={14} className="shrink-0 text-subtle" />}
          <span className="leading-snug">
            {t("Notifications du navigateur", "Browser notifications")}
            <span className="block text-[11px] text-subtle">
              {active
                ? t("Activées — même quand l'onglet est en arrière-plan", "On — even when the tab is in the background")
                : permission === "denied"
                  ? t("Bloquées dans les réglages du navigateur", "Blocked in your browser settings")
                  : t("Désactivées", "Off")}
            </span>
          </span>
        </span>
        {permission !== "denied" && (
          <button
            type="button"
            role="switch"
            aria-checked={active}
            disabled={busy}
            onClick={() => (active ? save(false) : enable())}
            className={cn(
              "relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:cursor-wait",
              active ? "bg-brand" : "bg-line",
            )}
            aria-label={t("Notifications du navigateur", "Browser notifications")}
          >
            {busy ? (
              <Loader2 size={12} className="mx-auto animate-spin text-white" />
            ) : (
              <span
                className={cn(
                  "inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200",
                  active ? "translate-x-[18px]" : "translate-x-0.5",
                )}
              />
            )}
          </button>
        )}
      </div>
      {(permission === "denied" || blockedHint) && (
        <p className="mt-1.5 text-[11px] leading-snug text-subtle">
          {t(
            "Autorisez les notifications pour ce site via l'icône à gauche de la barre d'adresse, puis réessayez. Dans l'aperçu intégré, ouvrez l'app dans un nouvel onglet.",
            "Allow notifications for this site from the icon left of the address bar, then try again. In the embedded preview, open the app in a new tab.",
          )}
        </p>
      )}
    </div>
  );
}
