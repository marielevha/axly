'use client';

import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react';
import { currentWorkspaceSlug } from './workspace-client';

/** Per-tab UI preferences, isolated between Community and each workspace. */
export function useSessionViewState<T>(name: string, initial: T, parse: (value: unknown) => T | null) {
  const key = `axly:view:${currentWorkspaceSlug() ?? 'community'}:${name}`;
  const defaults = useRef(initial), parser = useRef(parse);
  parser.current = parse;
  const [stored, setStored] = useState<{ key: string | null; value: T }>({ key: null, value: initial });
  useEffect(() => {
    let value = defaults.current;
    try { const raw = sessionStorage.getItem(key); if (raw) value = parser.current(JSON.parse(raw)) ?? value; } catch { /* Storage may be blocked or contain an old format. */ }
    setStored({ key, value });
  }, [key]);
  useEffect(() => {
    if (stored.key !== key) return;
    try { sessionStorage.setItem(key, JSON.stringify(stored.value)); } catch { /* Preferences remain usable in memory. */ }
  }, [key, stored]);
  const setValue = useCallback((next: SetStateAction<T>) => {
    setStored(previous => ({ key, value: typeof next === 'function' ? (next as (value: T) => T)(previous.key === key ? previous.value : defaults.current) : next }));
  }, [key]);
  return [stored.key === key ? stored.value : defaults.current, setValue] as const;
}
