'use client';

import { createContext, useContext, useRef, type ReactNode } from 'react';
import type { Me } from '@/lib/types';

// Browser memory only, owned by the root layout. Never shared between requests
// or persisted to storage; signing in/out reloads the document and clears it.
const SessionCacheContext = createContext<Map<string, Me> | null>(null);

export function SessionCacheProvider({ children }: { children: ReactNode }) {
  const cache = useRef(new Map<string, Me>());
  return <SessionCacheContext.Provider value={cache.current}>{children}</SessionCacheContext.Provider>;
}

export function useSessionCache() {
  return useContext(SessionCacheContext);
}
