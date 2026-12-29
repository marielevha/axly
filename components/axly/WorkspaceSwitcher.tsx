"use client";
import { translate } from "@/lib/translations";

import { useEffect, useState } from 'react';
import { Building2, ChevronDown, Globe, LockKeyhole, Plus } from 'lucide-react';
import { PublicLink } from '@/components/axly/PublicLink';
import { useApi } from '@/lib/client';
import { currentWorkspaceSlug } from '@/lib/workspace-client';
import { DismissibleDetails } from '@/components/axly/DismissibleDetails';
import type { WorkspaceSummary } from '@/lib/workspace-types';
import { useI18n } from '@/lib/i18n';
import { duplicateWorkspaceNames, workspaceNameKey } from '@/lib/workspace-slugs';
export function WorkspaceSwitcher() {
  const { t, lang } = useI18n();
  const [slug, setSlug] = useState<string | null>(null);
  const api = useApi<{ workspaces: WorkspaceSummary[] }>('/api/workspaces');
  useEffect(() => setSlug(currentWorkspaceSlug()), []);
  useEffect(() => {
    const refresh = () => { void api.refresh(); };
    window.addEventListener('axly:workspace-updated',refresh);
    return () => window.removeEventListener('axly:workspace-updated',refresh);
  }, [api.refresh]);
  const active = api.data?.workspaces.find(workspace => workspace.slug === slug);
  const duplicates = duplicateWorkspaceNames(api.data?.workspaces ?? []);
  const activeDuplicate = active && duplicates.has(workspaceNameKey(active.name));
  const Icon = slug ? Building2 : Globe;
  return <DismissibleDetails className="group relative shrink-0">
    <summary title={active ? `${active.name} (/w/${active.slug})` : 'Axly Community'} className="flex h-9 cursor-pointer list-none items-center gap-1.5 rounded-xl border border-line bg-page px-2 text-xs font-semibold text-ink focus-visible:outline focus-visible:outline-brand" aria-label={translate(lang, "components.axly.WorkspaceSwitcher.switch.workspace")}>
      {active?.logo ? <img src={active.logo} alt="" className="h-5 w-5 shrink-0 rounded object-contain" /> : <Icon size={15} />}
      <span className="hidden min-w-0 max-w-[140px] text-left xl:block"><span className="block truncate">{active?.name ?? (slug ? 'Axly Teams' : 'Community')}</span>{activeDuplicate && <span className="block truncate text-[10px] font-normal text-subtle">/{active.slug}</span>}</span><ChevronDown size={12} />
    </summary>
    <div className="fixed left-3 top-14 z-50 hidden w-[280px] group-open:block sm:absolute sm:left-0 sm:top-11 max-w-[calc(100vw-32px)] rounded-2xl border border-line bg-panel p-2 shadow-lg">
      <p className="px-3 py-2 text-[10px] font-semibold uppercase tracking-widest text-subtle">{translate(lang, "components.axly.WorkspaceSwitcher.my.workspace")}</p>
      <PublicLink href="/" className="flex items-center gap-3 rounded-xl p-3 text-sm text-ink hover:bg-raised"><Globe size={18} className="text-brand" /><span><strong className="block text-xs">Axly Community</strong><span className="text-[11px] text-subtle">{translate(lang, "components.axly.WorkspaceSwitcher.public.free.your.personal.account")}</span></span>{!slug && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-brand" />}</PublicLink>
      {api.data?.workspaces.map(workspace => <a href={`/w/${workspace.slug}`} key={workspace.id} aria-current={workspace.slug === slug ? 'page' : undefined} title={`${workspace.name} (/w/${workspace.slug})`} className="flex items-center gap-3 rounded-xl p-3 text-sm text-ink hover:bg-raised"><span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg" style={{ backgroundColor: `${workspace.accent}18`, color: workspace.accent }}>{workspace.logo ? <img src={workspace.logo} alt="" className="h-full w-full object-contain" /> : <Building2 size={18} />}</span><span className="min-w-0"><strong className="block truncate text-xs">{workspace.name}</strong>{duplicates.has(workspaceNameKey(workspace.name)) && <span className="block break-all text-[11px] font-medium text-ink/75">/w/{workspace.slug}</span>}<span className="flex items-center gap-1 text-[11px] text-subtle"><LockKeyhole size={10} />{t("WorkspaceSwitcher.private.workspace")}</span></span>{workspace.slug === slug && <span className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />}</a>)}
      <a href="/teams/create" className="mt-1 flex items-center gap-2 border-t border-line p-3 text-xs font-semibold text-brand"><Plus size={15} />{t("WorkspaceSwitcher.create.your.team")}</a>
    </div>
  </DismissibleDetails>;
}
