"use client";
import { useState } from 'react';
import { apiSend, useApi } from '@/lib/client';
import { useI18n } from '@/lib/i18n';
import { Button, Card, Modal } from './ui';
import { currentWorkspaceSlug } from '@/lib/workspace-client';
import { parsePromptImport, PROMPT_IMPORT_BYTES, PROMPT_IMPORT_EXAMPLE } from '@/lib/prompt-import';
const preferencesUrl = '/api/auth/prompt-import-preferences';

export function PromptImportPreferences() {
  const { t } = useI18n();
  const api = useApi<{ enabled: boolean }>(preferencesUrl);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  async function update(enabled: boolean) {
    setBusy(true); setSaved(false);
    try { await apiSend(preferencesUrl, 'PATCH', { enabled }); await api.reload(); setSaved(true); }
    catch { /* Shared action feedback. */ }
    finally { setBusy(false); }
  }
  return <Card className="space-y-3 p-5"><h2 className="font-display font-semibold">{t('PromptImport.preferenceTitle')}</h2><p className="text-sm text-subtle">{t('PromptImport.preferenceHint')}</p>
    {api.loading && <p role="status">{t('common.loading')}</p>}
    {api.error && <Button onClick={() => void api.reload()}>{t('common.retry')}</Button>}
    {api.data && <label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={api.data.enabled} disabled={busy} onChange={event => void update(event.target.checked)} />{t('PromptImport.enable')}</label>}
    {saved && <p role="status" className="text-sm text-brand">{t('EmailPreferences.preferences.saved')}</p>}
  </Card>;
}

export function PromptImport({ onImported }: { onImported: () => void }) {
  const { t } = useI18n();
  const api = useApi<{ enabled: boolean }>(preferencesUrl);
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<ReturnType<typeof parsePromptImport>>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  async function read(file?: File) {
    setRows([]); setError('');
    if (!file) return;
    try {
      if (!file.name.toLowerCase().endsWith('.json') || file.size > PROMPT_IMPORT_BYTES) throw Error();
      setRows(parsePromptImport(JSON.parse((await file.text()).replace(/^\uFEFF/, ''))));
    } catch { setError(t('PromptImport.invalid')); }
  }
  async function submit() {
    setBusy(true); setError('');
    try {
      const result = await apiSend<{ imported: number }>('/api/prompts/import', 'POST', { prompts: rows });
      setNotice(t('PromptImport.success', { count: result.imported })); setRows([]); setOpen(false); onImported();
    } catch { setError(t('PromptImport.failed')); }
    finally { setBusy(false); }
  }
  function example() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(PROMPT_IMPORT_EXAMPLE, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'axly-prompts-example.json'; link.click(); URL.revokeObjectURL(url);
  }
  if (!api.data?.enabled) return null;
  return <div className="space-y-2"><Button variant="outline" onClick={() => { setOpen(true); setError(''); setRows([]); setNotice(''); }}>{t('PromptImport.open')}</Button>
    {notice && <p role="status" className="text-sm text-brand">{notice}</p>}
    <Modal open={open} onClose={() => { if (!busy) setOpen(false); }}><div className="space-y-4 p-2">
      <h2 className="font-display text-lg font-bold">{t('PromptImport.open')}</h2>
      <p className="rounded-lg bg-panel p-3 text-sm font-semibold">{t('PromptImport.destination', { workspace: currentWorkspaceSlug() ?? 'Axly Community' })}</p>
      <p className="text-sm text-subtle">{t('PromptImport.help')}</p>
      <Button variant="outline" onClick={example}>{t('PromptImport.example')}</Button>
      <label className="block space-y-2 text-sm"><span>{t('PromptImport.file')}</span><input type="file" accept=".json,application/json" disabled={busy} onChange={event => void read(event.target.files?.[0])} className="block w-full" /></label>
      {!!rows.length && <div className="max-h-52 overflow-y-auto"><p className="text-sm font-semibold">{t('PromptImport.preview', { count: rows.length })}</p><ul className="list-inside list-disc text-sm">{rows.map((row, index) => <li key={index}>{row.title}</li>)}</ul></div>}
      {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
      <Button disabled={!rows.length || busy} onClick={() => void submit()}>{busy ? t('common.loading') : t('PromptImport.confirm')}</Button>
    </div></Modal>
  </div>;
}
