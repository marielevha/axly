'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { readApi } from '@/lib/api-request';
import { workspaceSlugIssue, type WorkspaceSlugAvailability } from '@/lib/workspace-slugs';

export function useWorkspaceSlugAvailability(slug: string) {
  const [state, setState] = useState<{ slug: string; status: 'checking' | 'ready' | 'error'; result?: WorkspaceSlugAvailability }>({ slug: '', status: 'checking' });
  const sequence = useRef(0), controller = useRef<AbortController | null>(null);
  const verify = useCallback(async () => {
    const id = ++sequence.current;
    controller.current?.abort();
    const abort = new AbortController(); controller.current = abort;
    setState({ slug, status: 'checking' });
    try {
      const result = await readApi<WorkspaceSlugAvailability>(fetch, `/api/workspaces/availability?slug=${encodeURIComponent(slug)}`, { signal: abort.signal, cache: 'no-store' });
      if (sequence.current === id) setState({ slug, status: 'ready', result });
      return result;
    } catch (error) {
      if (sequence.current === id && !abort.signal.aborted) setState({ slug, status: 'error' });
      throw error;
    }
  }, [slug]);
  useEffect(() => {
    const timer = workspaceSlugIssue(slug) !== 'invalid' ? setTimeout(() => { void verify().catch(() => {}); }, 350) : undefined;
    return () => { clearTimeout(timer); sequence.current++; controller.current?.abort(); };
  }, [slug, verify]);
  const result = state.slug === slug ? state.result : undefined;
  const status = !slug ? 'idle' : workspaceSlugIssue(slug) === 'invalid' ? 'invalid' : state.slug !== slug ? 'checking' : state.status;
  return { status, result, verify, available: status === 'ready' && result?.available === true };
}
