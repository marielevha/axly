'use client';
import { Check, Sparkles } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import { workspaceThemeStyle } from '@/lib/workspace-theme';
import { Button } from './ui';

export function WorkspaceColorPreview({ accent }: { accent: string }) {
  const { t } = useI18n();
  return <section className="workspace-theme rounded-2xl border border-line bg-panel p-4" style={workspaceThemeStyle(accent)} data-workspace-color-preview aria-label={t('workspace.color.preview')}>
    <p className="mb-3 text-xs font-semibold text-subtle">{t('workspace.color.preview')}</p>
    <div className="flex flex-wrap items-center gap-3"><span className="rounded-full bg-brand px-3 py-2 text-xs font-semibold text-white"><Check size={13} className="mr-1 inline" />{t('workspace.color.active')}</span><Button type="button" size="sm"><Sparkles size={13} />{t('workspace.color.action')}</Button><span className="text-xs font-semibold text-brand">{t('workspace.color.link')}</span></div>
    <p className="mt-3 text-xs leading-5 text-subtle">{t('workspace.color.hint')}</p>
  </section>;
}
