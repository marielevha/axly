"use client";
import { useState, type FormEvent } from 'react';
import { Ban, Loader2, LockKeyhole, Plus, Trash2 } from 'lucide-react';
import { useApi, apiSend } from '@/lib/client';
import { useI18n } from '@/lib/i18n';
import { Button, Card } from '@/components/axly/ui';

type ReservedNickname = { id: string; nickname: string; is_system: boolean; created_at: string };

export function ReservedNicknamesPanel() {
  const { t } = useI18n();
  const api = useApi<{ items: ReservedNickname[] }>('/api/admin/nicknames');
  const [nickname, setNickname] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirm, setConfirm] = useState<string | null>(null);
  async function mutate(id?: string) {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await apiSend('/api/admin/nicknames', id ? 'DELETE' : 'POST', id ? { id } : { nickname: nickname.trim() }, { feedback: false });
      if (!id) setNickname('');
      setConfirm(null);
      setNotice(t(id ? 'ReservedNicknames.removed' : 'ReservedNicknames.added'));
      await api.reload();
    } catch (failure) { setError(failure instanceof Error ? failure.message : t('errors.unavailable')); }
    finally { setBusy(false); }
  }
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); void mutate(); }
  return <div className="space-y-4">
    <Card className="p-5">
      <h2 className="flex items-center gap-2 font-display font-semibold text-ink"><Ban size={18} className="text-brand" />{t('ReservedNicknames.title')}</h2>
      <p className="mt-2 text-sm text-subtle">{t('ReservedNicknames.description')}</p>
      <form onSubmit={submit} className="mt-4 flex flex-wrap items-end gap-3">
        <label className="min-w-0 flex-1"><span className="mb-1 block text-xs font-semibold text-subtle">{t('ReservedNicknames.input')}</span><input name="reserved-nickname" required minLength={2} maxLength={40} value={nickname} onChange={event => setNickname(event.target.value)} disabled={busy} className="input w-full" /></label>
        <Button type="submit" disabled={busy || nickname.trim().length < 2}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}{t('ReservedNicknames.add')}</Button>
      </form>
      {error && <p role="alert" className="mt-3 text-sm text-bad">{error}</p>}
      {notice && <p role="status" className="mt-3 text-sm text-ok">{notice}</p>}
    </Card>
    <Card className="p-5">
      {api.loading && <p role="status" className="text-sm text-subtle">{t('common.loading')}</p>}
      {api.error && <div role="alert"><p className="text-sm text-bad">{api.error}</p><Button variant="outline" onClick={() => void api.reload()}>{t('common.retry')}</Button></div>}
      <ul className="divide-y divide-line">{(api.data?.items ?? []).map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
        <span className="break-all font-medium text-ink">{item.nickname}</span>
        {item.is_system ? <span className="inline-flex items-center gap-1 text-xs text-subtle"><LockKeyhole size={13} />{t('ReservedNicknames.system')}</span>
          : confirm === item.id ? <span className="flex flex-wrap items-center gap-2"><span className="text-xs text-subtle">{t('ReservedNicknames.confirm')}</span><Button size="sm" variant="danger" disabled={busy} onClick={() => void mutate(item.id)}>{t('common.delete')}</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirm(null)}>{t('common.cancel')}</Button></span>
            : <Button size="sm" variant="ghost" aria-label={t('ReservedNicknames.remove', { nickname: item.nickname })} disabled={busy} onClick={() => setConfirm(item.id)}><Trash2 size={14} />{t('ReservedNicknames.release')}</Button>}
      </li>)}</ul>
    </Card>
  </div>;
}
