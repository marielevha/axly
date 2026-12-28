'use client';
import { useCallback, useEffect } from 'react';
import { useSessionViewState } from './use-session-view-state';
import { positiveInteger } from './pagination';

/** Preserve pages on return; changing a filter always starts at page one. */
export function useListPage(name: string, filter = '') {
  const [state, setState] = useSessionViewState(`pagination:${name}`, { page: 1, filter }, value => {
    const v = value as { page?: unknown; filter?: unknown } | null;
    return v && typeof v.filter === 'string' ? { page: positiveInteger(v.page, 1), filter: v.filter } : null;
  });
  const page = state.filter === filter ? state.page : 1;
  useEffect(() => {
    if (state.filter !== filter) setState({ page: 1, filter });
  }, [state.filter, filter, setState]);
  const setPage = useCallback((page: number) => setState({ page, filter }), [filter, setState]);
  return [page, setPage] as const;
}
