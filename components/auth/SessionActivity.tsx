'use client';
import { useEffect } from 'react';

/** Only visible human interaction renews idle time; background API polling does not. */
export function SessionActivity() {
  useEffect(() => {
    let disposed = false, busy = false, authenticated = false, expiresAt = 0, lastSent = 0, dirty = false;
    const controller = new AbortController();
    async function check(touch: boolean) {
      if (busy || disposed) return;
      busy = true;
      try {
        const response = await fetch('/api/auth/activity',{method:touch ? 'POST' : 'GET',cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])});
        if (disposed) return;
        if (response.status === 401) {
          if (authenticated) window.location.reload();
          authenticated = false; expiresAt = 0; dirty = false;
          return;
        }
        if (!response.ok) return; // A network/database outage is not a logout.
        const result = await response.json();
        authenticated = true; expiresAt = result.expiresAt;
        if (touch) {lastSent = Date.now();dirty = false;}
      } catch { /* Retry on the next activity; keep the server authoritative. */ }
      finally {busy = false;}
    }
    const tick = () => {
      if (document.visibilityState !== 'visible') return;
      if (expiresAt && Date.now() >= expiresAt) {void check(false);return;}
      if (dirty && Date.now() - lastSent >= 60000) void check(true);
    };
    const activity = (event: Event) => {if (!event.isTrusted || document.visibilityState !== 'visible') return;dirty = true;tick();};
    const visibility = () => {if (document.visibilityState === 'visible') {dirty = true;tick();}};
    const events = ['pointerdown','keydown','wheel','touchstart'];
    for (const event of events) window.addEventListener(event,activity,{passive:true});
    window.addEventListener('focus',activity);
    document.addEventListener('visibilitychange',visibility);
    if (document.visibilityState === 'visible') void check(true);
    const timer = window.setInterval(tick,15000);
    return () => {disposed = true;controller.abort();window.clearInterval(timer);for (const event of events) window.removeEventListener(event,activity);window.removeEventListener('focus',activity);document.removeEventListener('visibilitychange',visibility);};
  },[]);
  return null;
}
