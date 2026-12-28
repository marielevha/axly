"use client";
import { useListPage } from '@/lib/use-list-page';
import { PaginationControls } from './PaginationControls';
import type { Pagination } from '@/lib/pagination';
import { useI18n } from "@/lib/i18n";

import { translate } from "@/lib/translations";

import { useEffect, useState } from 'react';
import { Globe, Plus } from 'lucide-react';
import type { Prompt } from '@/lib/types';
import { useApi, apiSend } from '@/lib/client';
import { Button, Card } from '@/components/axly/ui';
export function CommunityImportPanel({ slug, canImport, collectionsEnabled }: { slug: string; canImport: boolean; collectionsEnabled: boolean }) {
  const { lang } = useI18n();

  const [search, setSearch] = useState(''), [items, setItems] = useState<(Prompt & { reuseAllowed: boolean })[]>([]), [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState('');
  const [confirmed, setConfirmed] = useState(false), [collectionId, setCollectionId] = useState('');
  const [collectionsPage, setCollectionsPage] = useListPage('import-collections');
  const collections = useApi<{ collections: { id: string; name: string; ownerEmail: string }[]; pagination?: Pagination }>(collectionsEnabled ? `/api/collections?page=${collectionsPage}` : null);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      // Deliberately read the public catalog, never the currently selected private API.
      fetch(`/api/community/catalog?search=${encodeURIComponent(search)}`, { signal: controller.signal }).then(async response => { if (!response.ok) throw new Error(translate(lang, "components.axly.CommunityImportPanel.catalog.unavailable")); return response.json(); }).then(data => setItems(data.prompts.slice(0, 24))).catch(e => { if (e.name !== 'AbortError') setError(e.message); });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [search]);
  async function add(prompt: Prompt) {
    if (!confirmed) { setError(translate(lang, "components.axly.CommunityImportPanel.first.confirm.that.you.will.retain.the.attribution")); return; }
    setBusy(prompt.id); setError(''); setNotice('');
    try { await apiSend(`/api/workspaces/${slug}/import`, 'POST', { promptId: prompt.id, collectionId: collectionId || null, confirmAttribution: true }); setNotice(`« ${prompt.title} » est disponible dans votre bibliothèque interne avec son attribution.`); }
    catch (e) { setError(e instanceof Error ? e.message : translate(lang, "components.axly.CommunityImportPanel.unable.to.import")); }
    finally { setBusy(''); }
  }
  return <div className="space-y-4"><Card className="space-y-4 p-5"><h2 className="flex items-center gap-2 font-semibold"><Globe size={18} className="text-brand" />{translate(lang, "components.axly.CommunityImportPanel.community.inspiration")}</h2><p className="text-xs leading-6 text-subtle">{translate(lang, "components.axly.CommunityImportPanel.add.an.internal.copy.only.if.the.author")}</p><input aria-label={translate(lang, "components.axly.CommunityImportPanel.search.community")} className="input w-full" placeholder={translate(lang, "components.axly.CommunityImportPanel.search.public.prompts")} value={search} onChange={event => setSearch(event.target.value)} />{collectionsEnabled && <select value={collectionId} onChange={event => setCollectionId(event.target.value)} className="input w-full" aria-label={translate(lang, "components.axly.CommunityImportPanel.destination.collection")}><option value="">{translate(lang, "components.axly.CommunityImportPanel.internal.library.only")}</option>{collectionId && !collections.data?.collections.some(c=>c.id===collectionId) && <option value={collectionId}>{translate(lang, 'pagination.selectedCollection')}</option>}{collections.data?.collections.map(collection => <option key={collection.id} value={collection.id}>{collection.name}</option>)}</select>}{collectionsEnabled && <PaginationControls pagination={collections.data?.pagination} onPage={setCollectionsPage} loading={collections.loading} compact />}<label className="flex items-start gap-2 text-xs text-subtle"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} className="mt-1 accent-[#EB6739]" /><span>{translate(lang, "components.axly.CommunityImportPanel.i.will.keep.the.original.author.s.attribution")}</span></label></Card>{error && <p role="alert" className="text-sm text-bad">{error}</p>}{notice && <p role="status" className="text-sm text-[#2B7750]">{notice}</p>}<div className="grid gap-4 md:grid-cols-2">{items.map(prompt => <Card key={prompt.id} className="flex flex-col p-5"><span className="text-[10px] uppercase tracking-widest text-brand">{translate(lang, "components.axly.CommunityImportPanel.community.public")}</span><h3 className="mt-2 font-display text-lg font-semibold">{prompt.title}</h3><p className="mt-2 line-clamp-2 text-xs leading-6 text-subtle">{prompt.description}</p><p className="my-4 text-xs text-subtle">{translate(lang, "AccountsView.by")}{" "}{prompt.authorName}</p><div className="mt-auto flex flex-wrap items-center justify-between gap-3"><a href={`/prompts/${prompt.id}`} className="text-xs font-semibold text-brand">{translate(lang, "components.axly.CommunityImportPanel.view.original")}</a><Button size="sm" variant="outline" disabled={!canImport || !prompt.reuseAllowed || !!busy || !confirmed} onClick={() => void add(prompt)}><Plus size={14} />{busy === prompt.id ? translate(lang, "components.axly.CommunityImportPanel.adding") : translate(lang, "components.axly.CommunityImportPanel.add.to.workspace")}</Button></div></Card>)}</div>{!items.length && <p className="p-6 text-center text-sm text-subtle">{translate(lang, "components.axly.CommunityImportPanel.no.public.prompts.found")}</p>}</div>;
}
