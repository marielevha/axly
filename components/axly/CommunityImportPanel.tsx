"use client";
import { useEffect, useState } from 'react';
import { Globe, Plus } from 'lucide-react';
import type { Prompt } from '@/lib/types';
import { useApi, apiSend } from '@/lib/client';
import { Button, Card } from '@/components/axly/ui';
export function CommunityImportPanel({ slug, canImport, collectionsEnabled }: { slug: string; canImport: boolean; collectionsEnabled: boolean }) {
  const [search, setSearch] = useState(''), [items, setItems] = useState<(Prompt & { reuseAllowed: boolean })[]>([]), [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState('');
  const [confirmed, setConfirmed] = useState(false), [collectionId, setCollectionId] = useState('');
  const collections = useApi<{ collections: { id: string; name: string; ownerEmail: string }[] }>(collectionsEnabled ? '/api/collections' : null);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      // Deliberately read the public catalog, never the currently selected private API.
      fetch(`/api/community/catalog?search=${encodeURIComponent(search)}`, { signal: controller.signal }).then(async response => { if (!response.ok) throw new Error('Catalogue indisponible.'); return response.json(); }).then(data => setItems(data.prompts.slice(0, 24))).catch(e => { if (e.name !== 'AbortError') setError(e.message); });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [search]);
  async function add(prompt: Prompt) {
    if (!confirmed) { setError('Confirmez d’abord la conservation de l’attribution.'); return; }
    setBusy(prompt.id); setError(''); setNotice('');
    try { await apiSend(`/api/workspaces/${slug}/import`, 'POST', { promptId: prompt.id, collectionId: collectionId || null, confirmAttribution: true }); setNotice(`« ${prompt.title} » est disponible dans votre bibliothèque interne avec son attribution.`); }
    catch (e) { setError(e instanceof Error ? e.message : 'Import impossible.'); }
    finally { setBusy(''); }
  }
  return <div className="space-y-4"><Card className="space-y-4 p-5"><h2 className="flex items-center gap-2 font-semibold"><Globe size={18} className="text-brand" />Inspirations Community</h2><p className="text-xs leading-6 text-subtle">Ajoutez une copie interne uniquement si l’auteur l’autorise. Sa signature et le lien original restent visibles ; le prompt public d’origine ne change pas.</p><input aria-label="Rechercher dans Community" className="input w-full" placeholder="Rechercher un prompt public…" value={search} onChange={event => setSearch(event.target.value)} />{collectionsEnabled && <select value={collectionId} onChange={event => setCollectionId(event.target.value)} className="input w-full" aria-label="Collection de destination"><option value="">Bibliothèque interne uniquement</option>{collections.data?.collections.map(collection => <option key={collection.id} value={collection.id}>{collection.name}</option>)}</select>}<label className="flex items-start gap-2 text-xs text-subtle"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} className="mt-1 accent-[#EB6739]" /><span>Je conserverai l’attribution à l’auteur original. L’ajout sera refusé si ses droits de réutilisation ne l’autorisent pas.</span></label></Card>{error && <p role="alert" className="text-sm text-bad">{error}</p>}{notice && <p role="status" className="text-sm text-[#2B7750]">{notice}</p>}<div className="grid gap-4 md:grid-cols-2">{items.map(prompt => <Card key={prompt.id} className="flex flex-col p-5"><span className="text-[10px] uppercase tracking-widest text-brand">Community · public</span><h3 className="mt-2 font-display text-lg font-semibold">{prompt.title}</h3><p className="mt-2 line-clamp-2 text-xs leading-6 text-subtle">{prompt.description}</p><p className="my-4 text-xs text-subtle">Par {prompt.authorName}</p><div className="mt-auto flex flex-wrap items-center justify-between gap-3"><a href={`/prompts/${prompt.id}`} className="text-xs font-semibold text-brand">Voir l’original</a><Button size="sm" variant="outline" disabled={!canImport || !prompt.reuseAllowed || !!busy || !confirmed} onClick={() => void add(prompt)}><Plus size={14} />{busy === prompt.id ? 'Ajout…' : 'Ajouter en interne'}</Button></div></Card>)}</div>{!items.length && <p className="p-6 text-center text-sm text-subtle">Aucun prompt public trouvé.</p>}</div>;
}
