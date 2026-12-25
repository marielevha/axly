'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';

type Guard = { dirty: boolean; message: string; bypassUntil: number };
let active: Guard | null = null;
let tracking = false;

export function confirmUnsavedNavigation(): boolean {
  if (!active?.dirty || Date.now() < active.bypassUntil) return true;
  if (!window.confirm(active.message)) return false;
  // One accepted action may also trigger a native beforeunload event.
  active.bypassUntil = Date.now() + 1000;
  return true;
}

function trackHistory() {
  if (tracking) return;
  tracking = true;
  const field = '__axlyNavigationIndex';
  let index: number = window.history.state?.[field] ?? 0, restoring = false;
  const push = history.pushState.bind(history), replace = history.replaceState.bind(history);
  replace({ ...history.state, [field]: index }, '');
  history.pushState = (state, unused, url) => { push({ ...state, [field]: ++index }, unused, url); };
  history.replaceState = (state, unused, url) => { replace({ ...state, [field]: index }, unused, url); };
  window.addEventListener('popstate', event => {
    if (restoring) { restoring = false; event.stopImmediatePropagation(); return; }
    const target = typeof event.state?.[field] === 'number' ? event.state[field] : index - 1;
    if (confirmUnsavedNavigation()) { index = target; return; }
    event.stopImmediatePropagation();
    restoring = true;
    history.go(index - target || 1);
  }, true);
}

/** Install before the router's passive popstate listeners, even before editing. */
export function useNavigationGuard() {
  useLayoutEffect(trackHistory, []);
}

export function useUnsavedChanges(dirty: boolean, message: string) {
  const guard = useRef<Guard>({ dirty, message, bypassUntil: 0 });
  guard.current.dirty = dirty;
  guard.current.message = message;
  useEffect(() => {
    trackHistory();
    const current = guard.current;
    active = current;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!current.dirty || Date.now() < current.bypassUntil) return;
      event.preventDefault();
      event.returnValue = '';
    };
    // Modern browsers announce history traversal before popstate and React routing.
    const navigation = (window as Window & { navigation?: EventTarget }).navigation;
    const traverse = (event: Event) => {
      const entry = event as Event & { navigationType?: string; hashChange?: boolean };
      if (entry.navigationType === 'traverse' && !entry.hashChange && event.cancelable && !confirmUnsavedNavigation()) event.preventDefault();
    };
    const click = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (!link || link.hasAttribute('download') || link.target && link.target !== '_self') return;
      const destination = new URL(link.href, location.href);
      if (destination.origin === location.origin && destination.pathname === location.pathname && destination.search === location.search) return;
      if (!confirmUnsavedNavigation()) { event.preventDefault(); event.stopImmediatePropagation(); }
    };
    window.addEventListener('beforeunload', beforeUnload);
    navigation?.addEventListener('navigate', traverse);
    document.addEventListener('click', click, true);
    return () => {
      if (active === current) active = null;
      window.removeEventListener('beforeunload', beforeUnload);
      navigation?.removeEventListener('navigate', traverse);
      document.removeEventListener('click', click, true);
    };
  }, []);
  return () => { guard.current.dirty = false; };
}
