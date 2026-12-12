"use client";
import { useI18n } from "@/lib/i18n";

import { translate } from "@/lib/translations";

import { useLayoutEffect, useRef, useState, type ElementType } from 'react';
import { cn } from '@/lib/utils';

export function AdaptiveNavigation<Key extends string>({ items, activeKey, onNavigate, variant = 'header', mobileIconsOnly = false }: {
  items: { key: Key; label: string; icon: ElementType }[];
  activeKey: Key | null;
  onNavigate: (key: Key) => void;
  variant?: 'header' | 'dock';
  mobileIconsOnly?: boolean;
}) {
  const { lang } = useI18n();

  const container = useRef<HTMLDivElement>(null), measurement = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(true);
  useLayoutEffect(() => {
    const available = container.current, full = measurement.current;
    if (!available || !full) return;
    const mobile = window.matchMedia('(max-width: 639px)');
    const measure = () => setCompact((mobileIconsOnly && mobile.matches) || Math.ceil(full.getBoundingClientRect().width) > available.clientWidth);
    const observer = new ResizeObserver(measure);
    observer.observe(available); observer.observe(full); measure();
    mobile.addEventListener('change', measure);
    return () => { observer.disconnect(); mobile.removeEventListener('change', measure); };
  }, [mobileIconsOnly]);
  const dock = variant === 'dock';
  const buttonStyle = dock
    ? 'flex min-h-11 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-[10px] font-semibold transition-colors'
    : 'flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold transition-colors';
  const navStyle = dock ? 'flex items-center gap-0.5 px-1 py-1.5' : 'flex items-center gap-0.5 rounded-full border border-line p-1';
  return <div ref={container} className={cn('relative min-w-0 flex-1', dock ? 'w-full' : 'hidden lg:block')}>
    {/* Measure the full menu independently so collapsing labels cannot cause oscillation. */}
    <div aria-hidden="true" className="pointer-events-none invisible absolute inset-0 overflow-hidden">
    <div ref={measurement} className={cn(navStyle, 'w-max')}>
      {items.map(item => <span key={item.key} className={cn(buttonStyle, 'shrink-0')}><item.icon size={dock ? 19 : 14} className="shrink-0" /><span className="whitespace-nowrap">{item.label}</span></span>)}
    </div>
    </div>
    <nav aria-label={translate(lang, "components.axly.AdaptiveNavigation.main.navigation")} data-compact={compact} className={cn(navStyle, 'mx-auto max-w-full overflow-x-auto', dock ? 'w-full justify-around' : 'w-max bg-page')}>
      {items.map(item => {
        const active = item.key === activeKey;
        return <button key={item.key} type="button" onClick={() => onNavigate(item.key)} aria-label={item.label} title={item.label} aria-current={active ? 'page' : undefined}
          className={cn(buttonStyle, 'cursor-pointer', dock && (compact ? 'min-w-0 flex-1' : 'grow shrink-0 basis-auto'), active ? dock ? 'bg-brand/15 text-brand' : 'bg-brand text-white shadow-chunky-sm' : 'text-subtle hover:bg-[var(--axly-elevated)] hover:text-ink')}>
          <item.icon aria-hidden="true" size={dock ? 19 : 14} className={cn('shrink-0', dock && active && 'stroke-[2.4]')} />
          {!compact && <span className="whitespace-nowrap">{item.label}</span>}
        </button>;
      })}
    </nav>
  </div>;
}
