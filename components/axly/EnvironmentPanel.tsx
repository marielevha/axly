"use client";
import { translate } from "@/lib/translations";

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, EyeOff, Loader2, Plus, RefreshCw, Save, Search, Settings2, ShieldCheck, X } from 'lucide-react';
import { apiSend, useApi } from '@/lib/client';
import { useI18n } from '@/lib/i18n';
import { Card, Button } from '@/components/axly/ui';
import type { readEnvironmentFile } from '@/lib/admin-environment-file';

type EnvironmentData = Awaited<ReturnType<typeof readEnvironmentFile>>;
export function EnvironmentPanel() {
  const { t, lang } = useI18n();
  const api = useApi<EnvironmentData>('/api/admin/environment');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [confirmation, setConfirmation] = useState<'update' | 'create' | null>(null);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newValue, setNewValue] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const changes = Object.keys(draft);
  const selectedChanges = confirmation === 'create' ? [newName.trim()] : changes;
  const canEdit = !!api.data?.writable && !busy && !api.error;
  const groups = { application: t("EnvironmentPanel.application"), database: t("EnvironmentPanel.database"), mail: t("EnvironmentPanel.transactional.email"), billing: t("EnvironmentPanel.teams.subscriptions"), support: t("EnvironmentPanel.voluntary.support"), custom: t("EnvironmentPanel.custom.variables") };
  useEffect(() => {
    if (confirmation && dialog.current && !dialog.current.open) dialog.current.showModal();
    if (!confirmation && dialog.current?.open) dialog.current.close();
  }, [confirmation]);
  function close() { if (!busy) { setConfirmation(null); setPassword(''); } }
  function change(name: string, value: string) {
    const row = api.data?.variables.find(v => v.name === name);
    setDraft(previous => {
      const next = { ...previous };
      if (row?.secret ? !value : value === (row?.value ?? '')) delete next[name]; else next[name] = value;
      return next;
    });
    setNotice(''); setError('');
  }
  function beginCreate(event: FormEvent) {
    event.preventDefault();
    const name = newName.trim();
    if (!canEdit) return;
    if (!/^[A-Z][A-Z0-9_]{0,127}$/.test(name)) { setError(t("EnvironmentPanel.use.uppercase.letters.numbers.and.underscores.starting.with")); return; }
    if (api.data?.variables.some(row => row.name === name && row.present)) { setError(t("EnvironmentPanel.this.variable.already.exists.edit.it.in.the")); return; }
    setNewName(name); setError(''); setPassword(''); setConfirmation('create');
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || !selectedChanges.length || !api.data) return;
    setBusy(true); setError('');
    try {
      const creating = confirmation === 'create';
      await apiSend('/api/admin/environment', creating ? 'POST' : 'PATCH', { changes: creating ? { [newName]: newValue } : draft, revision: api.data.revision, password }, { feedback: false });
      if (creating) {
        setDraft(previous => { const next = { ...previous }; delete next[newName]; return next; });
        setNewName(''); setNewValue(''); setAdding(false);
      } else setDraft({});
      setPassword(''); setConfirmation(null);
      setNotice(t("EnvironmentPanel.changes.saved.to.env.restart.the.application.and"));
      await api.reload();
    } catch (e) { setError(e instanceof Error ? e.message : t("EnvironmentPanel.unable.to.save")); }
    finally { setBusy(false); }
  }
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-display text-lg font-semibold text-ink">{t("EnvironmentPanel.server.environment")}</h2><p className="mt-1 text-sm text-subtle">{t("EnvironmentPanel.edit.the.settings.saved.in.this.instance.s")}</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" disabled={api.loading || busy} onClick={() => void api.reload()}><RefreshCw size={15} />{t("EnvironmentPanel.refresh")}</Button><Button size="sm" disabled={!canEdit} aria-expanded={adding} aria-controls="environment-create" onClick={() => { setAdding(value => !value); setError(''); }}><Plus size={15} />{t("EnvironmentPanel.add.variable")}</Button></div></div>
    {adding && <Card id="environment-create" className="p-5"><form onSubmit={beginCreate} className="space-y-4"><h3 className="text-sm font-semibold text-ink">{t("EnvironmentPanel.new.variable")}</h3><div className="grid gap-4 md:grid-cols-2"><label className="block text-sm font-medium text-ink">{t("EnvironmentPanel.variable.name")}<input autoFocus className="input mt-2 w-full font-mono" value={newName} onChange={event => setNewName(event.target.value.toUpperCase())} placeholder="AXLY_CUSTOM_SETTING" required pattern="[A-Z][A-Z0-9_]{0,127}" maxLength={128} autoComplete="off" spellCheck={false} disabled={busy} /></label><label className="block text-sm font-medium text-ink">{t("EnvironmentPanel.value")}<input className="input mt-2 w-full" type="password" value={newValue} onChange={event => setNewValue(event.target.value)} maxLength={4096} autoComplete="new-password" spellCheck={false} disabled={busy} /></label></div><p className="text-xs leading-relaxed text-subtle">{t("EnvironmentPanel.the.value.will.be.hidden.after.saving.sensitive")}</p><div className="flex justify-end gap-2"><Button type="button" variant="ghost" disabled={busy} onClick={() => { setAdding(false); setNewName(''); setNewValue(''); setError(''); }}>{t("common.cancel")}</Button><Button type="submit" disabled={!canEdit || !newName.trim()}><Plus size={15} />{t("EnvironmentPanel.add.variable.22483b")}</Button></div></form></Card>}

    <div className="flex gap-3 rounded-xl border border-line bg-raised/60 p-4"><ShieldCheck className="shrink-0 text-brand" size={20} /><div className="space-y-2 text-xs leading-relaxed text-subtle"><p>{t("EnvironmentPanel.existing.secrets.are.never.displayed.enter.a.new")}</p><p>{t("EnvironmentPanel.the.file.is.updated.immediately.services.keep.their")}</p></div></div>
    {api.data?.restartRequired && <p role="status" className="rounded-xl border border-brand/30 bg-brand/5 p-4 text-sm text-ink">{t("EnvironmentPanel.some.saved.values.differ.from.the.loaded.configuration")}</p>}
    {api.data && !api.data.writable && <p role="alert" className="rounded-xl border border-bad/30 bg-bad/5 p-4 text-sm text-bad">{t("EnvironmentPanel.env.or.its.directory.is.read.only.grant")}</p>}
    {notice && <p role="status" className="rounded-xl bg-brand/10 p-4 text-sm text-ink">{notice}</p>}
    {error && !confirmation && <p role="alert" className="text-sm text-bad">{error}</p>}
    <label className="relative block"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-subtle" /><input className="input w-full !pl-9" value={search} onChange={e => setSearch(e.target.value)} placeholder={t("EnvironmentPanel.search.variables")} aria-label={t("EnvironmentPanel.search.variables.33c50a")} /></label>
    {api.error ? <Card className="space-y-3 p-6 text-center"><p role="alert" className="text-sm text-bad">{t("EnvironmentPanel.unable.to.load.configuration")}</p><Button variant="outline" onClick={() => void api.reload()}>{t("common.retry")}</Button></Card> : api.loading && !api.data ? <p role="status" className="flex items-center justify-center gap-2 p-10 text-sm text-subtle"><Loader2 size={18} className="animate-spin" />{t("common.loading")}</p> : <>
      {Object.entries(groups).map(([group, label]) => {
        const rows = api.data?.variables.filter(v => v.group === group && v.name.toLowerCase().includes(search.toLowerCase())) ?? [];
        return rows.length ? <Card key={group} className="overflow-hidden"><h3 className="flex items-center gap-2 border-b border-line bg-raised/40 px-5 py-3 text-sm font-semibold text-ink"><Settings2 size={16} className="text-brand" />{label}</h3><div className="divide-y divide-line">{rows.map(row => <div key={row.name} className="grid gap-3 px-5 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-center md:gap-5"><div><label htmlFor={`env-${row.name}`} className="break-all font-mono text-xs font-medium text-ink">{row.name}</label><p className="mt-1 flex items-center gap-1.5 text-[11px] text-subtle">{row.secret ? <EyeOff size={13} /> : row.configured ? <Check size={13} /> : null}{!row.editable ? t("EnvironmentPanel.protected") : Object.hasOwn(draft, row.name) ? t("EnvironmentPanel.unsaved.change") : row.pendingRestart ? t("EnvironmentPanel.restart.required") : row.defaulted ? t("EnvironmentPanel.default") : row.configured ? t("EnvironmentPanel.configured") : t("EnvironmentPanel.not.configured")}</p></div><div className="flex min-w-0 items-center gap-2">{row.options ? <select id={`env-${row.name}`} className="input min-w-0 flex-1 !rounded-lg" disabled={!canEdit || !row.editable} value={draft[row.name] ?? row.value ?? ''} onChange={e => change(row.name, e.target.value)}>{!row.value && !Object.hasOwn(draft, row.name) && <option value="">{translate(lang, "studio.StudioView.message")}</option>}{row.options.map(value => <option key={value} value={value}>{value}</option>)}</select> : <input id={`env-${row.name}`} className="input min-w-0 flex-1 !rounded-lg" type={row.secret ? 'password' : 'text'} autoComplete={row.secret ? 'new-password' : 'off'} spellCheck={false} disabled={!canEdit || !row.editable} maxLength={4096} value={draft[row.name] ?? (row.secret ? '' : row.value ?? '')} placeholder={row.secret && row.configured ? t("EnvironmentPanel.protected.value.enter.to.replace") : '—'} onChange={e => change(row.name, e.target.value)} />}
          {Object.hasOwn(draft, row.name) && <Button size="sm" variant="ghost" aria-label={t("EnvironmentPanel.discard.change.to") + row.name} onClick={() => setDraft(previous => { const next = { ...previous }; delete next[row.name]; return next; })}><X size={14} /></Button>}
          {canEdit && row.editable && row.secret && row.configured && !['DATABASE_URL', 'SQLITE_PATH'].includes(row.name) && <Button variant="ghost" size="sm" onClick={() => setDraft(previous => ({ ...previous, [row.name]: '' }))}>{Object.hasOwn(draft, row.name) && draft[row.name] === '' ? t("EnvironmentPanel.will.be.cleared") : t("EnvironmentPanel.clear")}</Button>}
        </div></div>)}</div></Card> : null;
      })}
      {api.data && !api.data.variables.some(v => v.name.toLowerCase().includes(search.toLowerCase())) && <Card className="p-8 text-center text-sm text-subtle">{t("EnvironmentPanel.no.variables.match.this.search")}</Card>}
    </>}
    {changes.length > 0 && <div className="sticky bottom-20 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand/30 bg-panel p-4 shadow-lg md:bottom-4"><p className="text-sm font-semibold text-ink">{changes.length} {t("EnvironmentPanel.pending.change.s")}</p><div className="flex gap-2"><Button variant="ghost" disabled={busy} onClick={() => { setDraft({}); setError(''); }}>{t("EnvironmentPanel.discard")}</Button><Button disabled={!canEdit} onClick={() => { setError(''); setPassword(''); setConfirmation('update'); }}><Save size={15} />{t("EnvironmentPanel.save.to.env")}</Button></div></div>}
    <dialog ref={dialog} onCancel={event => { event.preventDefault(); close(); }} aria-labelledby="environment-confirm-title" className="m-auto w-full max-w-lg rounded-2xl border border-line bg-panel p-6 text-ink shadow-xl backdrop:bg-black/60" style={{ maxWidth: 'min(500px, calc(100vw - 32px))' }}><form onSubmit={save} className="space-y-4"><h3 id="environment-confirm-title" className="font-display text-lg font-semibold">{confirmation === 'create' ? t("EnvironmentPanel.confirm.new.variable") : t("EnvironmentPanel.confirm.configuration")}</h3><p className="text-sm text-subtle">{t("EnvironmentPanel.these.variables.will.be.updated.in.the.server")}</p><ul className="max-h-40 overflow-y-auto rounded-lg bg-raised p-3 font-mono text-xs">{selectedChanges.map(name => <li className="break-all" key={name}>{name}</li>)}</ul><label className="block text-sm font-medium">{t("EnvironmentPanel.your.administrator.password")}<input autoFocus type="password" required maxLength={128} autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} disabled={busy} className="input mt-2 w-full" /></label>{error && <p role="alert" className="text-sm text-bad">{error}</p>}<div className="flex justify-end gap-2"><Button type="button" variant="ghost" disabled={busy} onClick={close}>{t("common.cancel")}</Button><Button type="submit" disabled={busy || !password}>{busy && <Loader2 size={15} className="animate-spin" />}{t("EnvironmentPanel.confirm.and.save")}</Button></div></form></dialog>
  </div>;
}
