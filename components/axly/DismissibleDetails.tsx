"use client";
import { useState, type ComponentProps } from 'react';
import { useDismissiblePopover } from '@/lib/use-dismissible-popover';

export function DismissibleDetails({ onToggle, ...props }: ComponentProps<'details'>) {
  const [open, setOpen] = useState(false);
  const ref = useDismissiblePopover<HTMLDetailsElement>(open, () => { if (ref.current) ref.current.open = false; });
  return <details {...props} ref={ref} onToggle={event => { setOpen(event.currentTarget.open); onToggle?.(event); }} />;
}
