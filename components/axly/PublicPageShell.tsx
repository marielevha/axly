'use client';
import type { ReactNode } from 'react';
import { AxlyApp } from '@/components/axly/AxlyApp';

export function PublicPageShell({ children }: { children: ReactNode }) {
  return <AxlyApp pageContent={<div className="py-6 md:py-9">{children}</div>} />;
}
