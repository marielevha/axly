"use client";
import { scopedFetch } from '@/lib/workspace-client';
import { readApi } from '@/lib/api-request';


import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import type { PublicBadge } from "@/lib/badge-rules";

const EVENT = "axly-badges-changed";
let cache: PublicBadge[] | null = null;
let inflight: Promise<PublicBadge[]> | null = null;

async function fetchCatalog(force = false): Promise<PublicBadge[]> {
  if (!force && cache) return cache;
  if (!force && inflight) return inflight;
  inflight = readApi<{badges?:PublicBadge[]}>(scopedFetch,"/api/badges", { cache: "no-store" })
    .then((d: { badges?: PublicBadge[] }) => {
      cache = d.badges ?? [];
      return cache;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Ask every mounted badge component to refetch (after a new badge, a language change…). */
export function invalidateBadges() {
  cache = null;
  inflight = null;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

/** The signed-in member's badge catalog (designs, earned state, progress), shared across components. */
export function useBadgeCatalog() {
  const [badges, setBadges] = useState<PublicBadge[] | null>(cache);
  const [loading, setLoading] = useState(!cache);
  const [error,setError] = useState<string|null>(null);

  const load = useCallback(async (force = false) => {
    setLoading(true);
    try { const list = await fetchCatalog(force); setBadges(list);setError(null); }
    catch(e){setError(e instanceof Error?e.message:'Service indisponible.');}
    finally{setLoading(false);}
  }, []);

  useEffect(() => {
    load();
    const onChange = () => load();
    window.addEventListener(EVENT, onChange);
    return () => window.removeEventListener(EVENT, onChange);
  }, [load]);

  // names and progress labels are translated server-side: refetch on language change
  const { lang } = useI18n();
  const lastLang = useRef(lang);
  useEffect(() => {
    if (lastLang.current === lang) return;
    lastLang.current = lang;
    invalidateBadges();
  }, [lang]);

  const byKey = useMemo(() => new Map((badges ?? []).map((b) => [b.key, b])), [badges]);
  const byId = useMemo(() => new Map((badges ?? []).map((b) => [b.id, b])), [badges]);
  return { badges, byKey, byId, loading, error, retry:()=>load(true), reload: invalidateBadges };
}
