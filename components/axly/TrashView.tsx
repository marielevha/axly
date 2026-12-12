"use client";
import { useState } from 'react';
import { ArchiveRestore, ChevronLeft, ChevronRight, Loader2, Trash2 } from 'lucide-react';
import { apiSend, useApi } from '@/lib/client';
import { useI18n } from '@/lib/i18n';
import { Button, Card, Modal } from '@/components/axly/ui';
type Item = { id: string; name: string; kind: 'prompt' | 'collection'; deletedAt: string };
export function TrashView({ onRestored }: { onRestored: () => void }) {
  const { t, lang } = useI18n();
  const [page, setPage] = useState(0), [confirm, setConfirm] = useState<Item | null>(null), [busy, setBusy] = useState(false), [notice, setNotice] = useState('');
  const api = useApi<{ items: Item[]; hasMore: boolean }>(`/api/trash?page=${page}`);
  async function restore() {
    if (!confirm || busy) return;
    setBusy(true);
    try {
      await apiSend('/api/trash', 'POST', { id: confirm.id, kind: confirm.kind, action: 'restore' });
      setNotice(confirm.kind === 'prompt' ? t('Prompt restauré en brouillon. Vous pouvez le publier depuis le Labo.', 'Prompt restored as a draft. You can publish it from the Lab.') : t('Collection restaurée.', 'Collection restored.'));
      setConfirm(null); await api.reload(); onRestored();
    } catch { /* Shared action feedback preserves the confirmation for retry. */ }
    finally { setBusy(false); }
  }
  return <div className="space-y-4"><div><h2 className="flex items-center gap-2 font-display text-lg font-semibold text-ink"><Trash2 size={18} className="text-brand" />{t('Corbeille', 'Trash')}</h2><p className="mt-1 text-sm text-subtle">{t('Les prompts et collections supprimés de cet espace. Les prompts restaurés reviennent en brouillon ; leurs avis, versions et commentaires sont conservés.', 'Deleted prompts and collections in this space. Restored prompts return as drafts; their reviews, versions and comments are preserved.')}</p></div>
    {notice && <p role="status" className="rounded-xl bg-brand/10 p-3 text-sm text-ink">{notice}</p>}
    {api.error ? <Card className="space-y-3 p-6 text-center"><p role="alert" className="text-sm text-bad">{t('Impossible de charger la corbeille.', 'Unable to load trash.')}</p><Button variant="outline" onClick={() => void api.reload()}>{t('Réessayer', 'Try again')}</Button></Card> : api.loading && !api.data ? <p role="status" className="flex items-center justify-center gap-2 p-8 text-sm text-subtle"><Loader2 size={16} className="animate-spin" />{t('Chargement…', 'Loading…')}</p> : <Card className="overflow-hidden">{!api.data?.items.length ? <div className="space-y-2 p-10 text-center"><Trash2 size={28} className="mx-auto text-brand/60" /><p className="text-sm text-subtle">{t('La corbeille est vide.', 'Trash is empty.')}</p></div> : <ul className="divide-y divide-line">{api.data.items.map(item => <li key={`${item.kind}-${item.id}`} className="flex flex-wrap items-center gap-3 p-4"><div className="min-w-0 flex-1"><p className="break-words text-sm font-semibold text-ink">{item.name}</p><p className="mt-1 text-xs text-subtle">{item.kind === 'prompt' ? t('Prompt', 'Prompt') : t('Collection', 'Collection')} · {new Date(item.deletedAt).toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-GB')}</p></div><Button variant="outline" size="sm" onClick={() => setConfirm(item)}><ArchiveRestore size={14} />{t('Restaurer', 'Restore')}</Button></li>)}</ul>}
      <div className="flex items-center justify-between border-t border-line p-4"><Button size="sm" variant="ghost" disabled={!page} onClick={() => setPage(p => p - 1)}><ChevronLeft size={14} />{t('Précédent', 'Previous')}</Button><span className="text-xs text-subtle">{page + 1}</span><Button size="sm" variant="ghost" disabled={!api.data?.hasMore} onClick={() => setPage(p => p + 1)}>{t('Suivant', 'Next')}<ChevronRight size={14} /></Button></div></Card>}
    <Modal open={!!confirm} onClose={() => { if (!busy) setConfirm(null); }}><div className="space-y-4 p-6"><h3 className="font-display text-lg font-semibold text-ink">{t('Restaurer cet élément ?', 'Restore this item?')}</h3><p className="break-words text-sm font-medium text-ink">{confirm?.name}</p><p className="text-sm text-subtle">{confirm?.kind === 'prompt' ? t('Le prompt reviendra en brouillon, dans son espace d’origine. Il ne sera pas republié automatiquement.', 'The prompt will return as a draft in its original space. It will not be republished automatically.') : t('La collection retrouvera ses associations. Les prompts encore dans la corbeille resteront masqués.', 'The collection’s associations will be restored. Prompts still in trash will remain hidden.')}</p><div className="flex justify-end gap-2"><Button variant="ghost" disabled={busy} onClick={() => setConfirm(null)}>{t('Annuler', 'Cancel')}</Button><Button disabled={busy} onClick={() => void restore()}>{busy && <Loader2 size={14} className="animate-spin" />}{t('Restaurer', 'Restore')}</Button></div></div></Modal>
  </div>;
}
