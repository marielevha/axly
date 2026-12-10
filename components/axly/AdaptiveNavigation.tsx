"use client";
import { useLayoutEffect, useRef, useState, type ElementType } from 'react';
import { cn } from '@/lib/utils';

export function AdaptiveNavigation<Key extends string>({ items, activeKey, onNavigate }: {
  items: { key: Key; label: string; icon: ElementType }[];
  activeKey: Key | null;
  onNavigate: (key: Key) => void;
}) {
  const container = useRef<HTMLDivElement>(null), measurement = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(true);
  useLayoutEffect(() => {
    const available = container.current, full = measurement.current;
    if (!available || !full) return;
    const measure = () => setCompact(full.getBoundingClientRect().width > available.clientWidth);
    const observer = new ResizeObserver(measure);
    observer.observe(available); observer.observe(full); measure();
    return () => observer.disconnect();
  }, []);
  const buttonStyle = 'flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold transition-colors';
  return <div ref={container} className="relative hidden min-w-0 flex-1 lg:block">
    {/* Measure the full menu independently so collapsing labels cannot cause oscillation. */}
    <div aria-hidden="true" className="pointer-events-none invisible absolute inset-0 overflow-hidden">
    <div ref={measurement} className="flex w-max items-center gap-0.5 rounded-full border border-line p-1">
      {items.map(item => <span key={item.key} className={buttonStyle}><item.icon size={14} className="shrink-0" /><span className="whitespace-nowrap">{item.label}</span></span>)}
    </div>
    </div>
    <nav aria-label="Navigation principale" data-compact={compact} className="mx-auto flex w-max max-w-full items-center gap-0.5 overflow-x-auto rounded-full border border-line bg-page p-1">
      {items.map(item => {
        const active = item.key === activeKey;
        return <button key={item.key} type="button" onClick={() => onNavigate(item.key)} aria-label={item.label} title={item.label} aria-current={active ? 'page' : undefined}
          className={cn(buttonStyle, 'cursor-pointer', active ? 'bg-brand text-white shadow-chunky-sm' : 'text-subtle hover:bg-[var(--axly-elevated)] hover:text-ink')}>
          <item.icon size={14} className="shrink-0" />
          {(!compact || active) && <span className="whitespace-nowrap">{item.label}</span>}
        </button>;
      })}
    </nav>
  </div>;
}
