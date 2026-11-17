"use client";
import { scopedFetch } from '@/lib/workspace-client';


import { useCallback, useEffect, useRef, useState } from "react";

/** Small fetch-with-refresh hook for API data. */
export function useApi<T>(url: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const urlRef = useRef(url);
  urlRef.current = url;

  const load = useCallback(async (silent?: unknown) => {
    if (!urlRef.current) return;
    // silent refresh (live updates): keep showing the current data, no spinner
    if (silent !== true) setLoading(true);
    try {
      const res = await scopedFetch(urlRef.current, { cache: "no-store" });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      setData((await res.json()) as T);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  useEffect(() => {
    load();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, ...deps]);

  const refresh = useCallback(() => load(true), [load]);

  return { data, loading, error, reload: load, refresh, setData };
}

/** POST/PATCH helper returning parsed JSON; throws with server error message. */
export async function apiSend<T = unknown>(
  url: string,
  method: "POST" | "PATCH" | "DELETE",
  body?: unknown,
): Promise<T> {
  const res = await scopedFetch(url, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data?.error || "Something went wrong");
  return data;
}
