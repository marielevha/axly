'use client';
import { Building2, Check, Loader2 } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import type { useWorkspaceSlugAvailability } from '@/lib/use-workspace-slug-availability';
import { Button } from './ui';

export function WorkspaceAddressField({ name, slug, onName, onSlug, onGenerate, availability }: {
  name: string; slug: string; onName: (name: string) => void; onSlug: (slug: string) => void; onGenerate: () => void;
  availability: ReturnType<typeof useWorkspaceSlugAvailability>;
}) {
  const { t } = useI18n();
  const { status, result } = availability;
  return <>
    <Building2 size={26} className="text-brand" />
    <h2 className="font-display text-xl font-semibold">{t('WorkspaceSwitcher.create.your.team')}</h2>
    <label htmlFor="workspace-name" className="block text-sm">{t('app.teams.create.page.company.name')}
      <input id="workspace-name" className="input mt-2 w-full" value={name} required minLength={2} maxLength={80} onChange={event => onName(event.target.value)} />
    </label>
    <div className="space-y-2">
      <label htmlFor="workspace-slug" className="block text-sm">{t('app.teams.create.page.workspace.address')}</label>
      <div className="flex items-center gap-2"><span className="text-xs text-subtle">/w/</span><input id="workspace-slug" className="input w-full" value={slug} onChange={event => onSlug(event.target.value.toLowerCase())} required minLength={2} maxLength={63} pattern="[a-z0-9][a-z0-9-]+" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby="workspace-slug-status" aria-invalid={status === 'invalid' || result?.available === false} /></div>
      <button type="button" className="text-xs font-semibold text-brand hover:underline disabled:opacity-50" disabled={!name.trim()} onClick={onGenerate}>{t('workspace.slug.generate')}</button>
      <div id="workspace-slug-status" role="status" aria-live="polite" className="min-h-5 text-xs">
        {status === 'checking' && <span className="flex items-center gap-1.5 text-subtle"><Loader2 size={13} className="animate-spin" />{t('workspace.slug.checking')}</span>}
        {status === 'invalid' && <span className="text-bad">{t('workspace.slug.invalid')}</span>}
        {status === 'error' && <span className="text-bad">{t('workspace.slug.checkFailed')} <Button type="button" size="sm" variant="ghost" onClick={() => { void availability.verify().catch(() => {}); }}>{t('common.retry')}</Button></span>}
        {status === 'ready' && result?.available && <span className="flex items-center gap-1.5 text-brand"><Check size={13} />{t('workspace.slug.available')}</span>}
        {status === 'ready' && result && !result.available && <span className="text-bad">{t(result.reason === 'reserved' ? 'workspace.slug.reserved' : 'workspace.slug.taken')}</span>}
      </div>
      {status === 'ready' && Boolean(result?.suggestions.length) && <div className="space-y-2"><p className="text-xs text-subtle">{t('workspace.slug.suggestions')}</p><div className="flex flex-wrap gap-2">{result!.suggestions.map(suggestion => <button key={suggestion} type="button" onClick={() => onSlug(suggestion)} className="max-w-full break-all rounded-lg border border-line px-3 py-1.5 text-left text-xs font-semibold text-brand hover:border-brand">{suggestion}</button>)}</div></div>}
    </div>
  </>;
}
