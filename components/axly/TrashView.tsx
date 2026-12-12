"use client";
import { translate } from "@/lib/translations";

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
      setNotice(confirm.kind === "prompt" ? t("TrashView.prompt.restored.as.a.draft.you.can.publish") : t("TrashView.collection.restored"));
      setConfirm(null); await api.reload(); onRestored();
    } catch { /* Shared action feedback preserves the confirmation for retry. */ }
    finally { setBusy(false); }
  }
  return <div className="space-y-4"><div><h2 className="flex items-center gap-2 font-display text-lg font-semibold text-ink"><Trash2 size={18} className="text-brand" />{t("CollectionsView.trash")}</h2><p className="mt-1 text-sm text-subtle">{t("TrashView.deleted.prompts.and.collections.in.this.space.restored")}</p></div>
    {notice && <p role="status" className="rounded-xl bg-brand/10 p-3 text-sm text-ink">{notice}</p>}
    {api.error ? <Card className="space-y-3 p-6 text-center"><p role="alert" className="text-sm text-bad">{t("TrashView.unable.to.load.trash")}</p><Button variant="outline" onClick={() => void api.reload()}>{t("common.retry")}</Button></Card> : api.loading && !api.data ? <p role="status" className="flex items-center justify-center gap-2 p-8 text-sm text-subtle"><Loader2 size={16} className="animate-spin" />{t("common.loading")}</p> : <Card className="overflow-hidden">{!api.data?.items.length ? <div className="space-y-2 p-10 text-center"><Trash2 size={28} className="mx-auto text-brand/60" /><p className="text-sm text-subtle">{t("TrashView.trash.is.empty")}</p></div> : <ul className="divide-y divide-line">{api.data.items.map(item => <li key={`${item.kind}-${item.id}`} className="flex flex-wrap items-center gap-3 p-4"><div className="min-w-0 flex-1"><p className="break-words text-sm font-semibold text-ink">{item.name}</p><p className="mt-1 text-xs text-subtle">{item.kind === "prompt" ? t("PromptDetail.prompt") : t("TrashView.collection")} · {new Date(item.deletedAt).toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-GB')}</p></div><Button variant="outline" size="sm" onClick={() => setConfirm(item)}><ArchiveRestore size={14} />{t("MyPromptsView.restore")}</Button></li>)}</ul>}
      <div className="flex items-center justify-between border-t border-line p-4"><Button size="sm" variant="ghost" disabled={!page} onClick={() => setPage(p => p - 1)}><ChevronLeft size={14} />{t("MailAdminView.previous")}</Button><span className="text-xs text-subtle">{page + 1}</span><Button size="sm" variant="ghost" disabled={!api.data?.hasMore} onClick={() => setPage(p => p + 1)}>{t("MailAdminView.next")}<ChevronRight size={14} /></Button></div></Card>}
    <Modal open={!!confirm} onClose={() => { if (!busy) setConfirm(null); }}><div className="space-y-4 p-6"><h3 className="font-display text-lg font-semibold text-ink">{t("TrashView.restore.this.item")}</h3><p className="break-words text-sm font-medium text-ink">{confirm?.name}</p><p className="text-sm text-subtle">{confirm?.kind === "prompt" ? t("TrashView.the.prompt.will.return.as.a.draft.in") : t("TrashView.the.collection.s.associations.will.be.restored.prompts")}</p><div className="flex justify-end gap-2"><Button variant="ghost" disabled={busy} onClick={() => setConfirm(null)}>{t("common.cancel")}</Button><Button disabled={busy} onClick={() => void restore()}>{busy && <Loader2 size={14} className="animate-spin" />}{t("MyPromptsView.restore")}</Button></div></div></Modal>
  </div>;
}
