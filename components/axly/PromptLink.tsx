'use client';

import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { useI18n } from '@/lib/i18n';
import { workspacePagePath } from '@/lib/workspace-client';

export function PromptLink({ promptId, onOpen, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { promptId: string; onOpen: (id: string) => void; children: ReactNode }) {
  const { lang } = useI18n();
  return <a {...props} href={workspacePagePath(`/prompts/${promptId}`, lang)} onClick={event => {
    event.stopPropagation();
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onOpen(promptId);
  }}>{children}</a>;
}
