"use client";
import { useEffect, useRef } from 'react';

const OPEN_EVENT = 'axly:popover-open';
/** Shared dismissal for transient menus, without treating form disclosures as menus. */
export function useDismissiblePopover<T extends HTMLElement>(open: boolean, onDismiss: () => void) {
  const ref = useRef<T>(null), dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  useEffect(() => {
    if (!open || !ref.current) return;
    const element = ref.current;
    const outside = (event: Event) => {
      if (event.target instanceof Node && !element.contains(event.target)) dismiss.current();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault(); event.stopPropagation();
      dismiss.current();
      const trigger = element.querySelector<HTMLElement>('summary,button');
      requestAnimationFrame(() => { if (trigger?.isConnected) trigger.focus(); });
    };
    const anotherOpened = (event: Event) => {
      if ((event as CustomEvent).detail !== element) dismiss.current();
    };
    document.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: element }));
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape, true);
    document.addEventListener(OPEN_EVENT, anotherOpened);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape, true);
      document.removeEventListener(OPEN_EVENT, anotherOpened);
    };
  }, [open]);
  return ref;
}
