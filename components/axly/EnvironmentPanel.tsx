"use client";
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, EyeOff, Loader2, Plus, RefreshCw, Save, Search, Settings2, ShieldCheck, X } from 'lucide-react';
import { apiSend, useApi } from '@/lib/client';
import { useI18n } from '@/lib/i18n';
import { Card, Button } from '@/components/axly/ui';
import type { readEnvironmentFile } from '@/lib/admin-environment-file';

type EnvironmentData = Awaited<ReturnType<typeof readEnvironmentFile>>;
export function EnvironmentPanel() {
  const { t } = useI18n();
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
  const groups = { application: t('Application', 'Application'), database: t('Base de données', 'Database'), mail: t('E-mails transactionnels', 'Transactional email'), billing: t('Abonnements Teams', 'Teams subscriptions'), support: t('Soutien volontaire', 'Voluntary support'), custom: t('Variables personnalisées', 'Custom variables') };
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
    if (!/^[A-Z][A-Z0-9_]{0,127}$/.test(name)) { setError(t('Utilisez des lettres majuscules, chiffres et underscores, en commençant par une lettre.', 'Use uppercase letters, numbers and underscores, starting with a letter.')); return; }
    if (api.data?.variables.some(row => row.name === name && row.present)) { setError(t('Cette variable existe déjà. Modifiez-la dans la liste.', 'This variable already exists. Edit it in the list.')); return; }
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
      setNotice(t('Modifications enregistrées dans le .env. Redémarrez l’application et le worker mail pour charger les nouvelles valeurs.', 'Changes saved to .env. Restart the application and mail worker to load the new values.'));
      await api.reload();
    } catch (e) { setError(e instanceof Error ? e.message : t('Enregistrement impossible.', 'Unable to save.')); }
    finally { setBusy(false); }
  }
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-display text-lg font-semibold text-ink">{t('Environnement du serveur', 'Server environment')}</h2><p className="mt-1 text-sm text-subtle">{t('Modifiez les réglages enregistrés dans le fichier .env de cette instance.', 'Edit the settings saved in this instance’s .env file.')}</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" disabled={api.loading || busy} onClick={() => void api.reload()}><RefreshCw size={15} />{t('Actualiser', 'Refresh')}</Button><Button size="sm" disabled={!canEdit} aria-expanded={adding} aria-controls="environment-create" onClick={() => { setAdding(value => !value); setError(''); }}><Plus size={15} />{t('Ajouter une variable', 'Add variable')}</Button></div></div>
    {adding && <Card id="environment-create" className="p-5"><form onSubmit={beginCreate} className="space-y-4"><h3 className="text-sm font-semibold text-ink">{t('Nouvelle variable', 'New variable')}</h3><div className="grid gap-4 md:grid-cols-2"><label className="block text-sm font-medium text-ink">{t('Nom de la variable', 'Variable name')}<input autoFocus className="input mt-2 w-full font-mono" value={newName} onChange={event => setNewName(event.target.value.toUpperCase())} placeholder="AXLY_CUSTOM_SETTING" required pattern="[A-Z][A-Z0-9_]{0,127}" maxLength={128} autoComplete="off" spellCheck={false} disabled={busy} /></label><label className="block text-sm font-medium text-ink">{t('Valeur', 'Value')}<input className="input mt-2 w-full" type="password" value={newValue} onChange={event => setNewValue(event.target.value)} maxLength={4096} autoComplete="new-password" spellCheck={false} disabled={busy} /></label></div><p className="text-xs leading-relaxed text-subtle">{t('La valeur sera masquée après enregistrement. Les variables système sensibles sont protégées. Une variable NEXT_PUBLIC_ peut ?tre exposée au navigateur après compilation.', 'The value will be hidden after saving. Sensitive system variables are protected. A NEXT_PUBLIC_ variable may be exposed to the browser after a build.')}</p><div className="flex justify-end gap-2"><Button type="button" variant="ghost" disabled={busy} onClick={() => { setAdding(false); setNewName(''); setNewValue(''); setError(''); }}>{t('Annuler', 'Cancel')}</Button><Button type="submit" disabled={!canEdit || !newName.trim()}><Plus size={15} />{t('Ajouter la variable', 'Add variable')}</Button></div></form></Card>}

    <div className="flex gap-3 rounded-xl border border-line bg-raised/60 p-4"><ShieldCheck className="shrink-0 text-brand" size={20} /><div className="space-y-2 text-xs leading-relaxed text-subtle"><p>{t('Les secrets existants ne sont jamais affichés. Saisissez une nouvelle valeur pour les remplacer. Une sauvegarde privée est créée avant chaque enregistrement.', 'Existing secrets are never displayed. Enter a new value to replace them. A private backup is created before each save.')}</p><p>{t('Le fichier est modifié immédiatement ; les services continuent d’utiliser leur configuration chargée jusqu’au redémarrage. Le mode Node et la clé de chiffrement nécessitent une maintenance dédiée.', 'The file is updated immediately; services keep their loaded configuration until restarted. Node mode and encryption key changes require dedicated maintenance.')}</p></div></div>
    {api.data?.restartRequired && <p role="status" className="rounded-xl border border-brand/30 bg-brand/5 p-4 text-sm text-ink">{t('Certaines valeurs enregistrées diffèrent de la configuration chargée. Un redémarrage est nécessaire.', 'Some saved values differ from the loaded configuration. A restart is required.')}</p>}
    {api.data && !api.data.writable && <p role="alert" className="rounded-xl border border-bad/30 bg-bad/5 p-4 text-sm text-bad">{t('Le fichier .env ou son dossier est en lecture seule. Autorisez l’écriture au compte de l’application pour activer les modifications.', '.env or its directory is read only. Grant write access to the application account to enable editing.')}</p>}
    {notice && <p role="status" className="rounded-xl bg-brand/10 p-4 text-sm text-ink">{notice}</p>}
    {error && !confirmation && <p role="alert" className="text-sm text-bad">{error}</p>}
    <label className="relative block"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-subtle" /><input className="input w-full !pl-9" value={search} onChange={e => setSearch(e.target.value)} placeholder={t('Rechercher une variable…', 'Search variables…')} aria-label={t('Rechercher une variable', 'Search variables')} /></label>
    {api.error ? <Card className="space-y-3 p-6 text-center"><p role="alert" className="text-sm text-bad">{t('Impossible de charger la configuration.', 'Unable to load configuration.')}</p><Button variant="outline" onClick={() => void api.reload()}>{t('Réessayer', 'Try again')}</Button></Card> : api.loading && !api.data ? <p role="status" className="flex items-center justify-center gap-2 p-10 text-sm text-subtle"><Loader2 size={18} className="animate-spin" />{t('Chargement…', 'Loading…')}</p> : <>
      {Object.entries(groups).map(([group, label]) => {
        const rows = api.data?.variables.filter(v => v.group === group && v.name.toLowerCase().includes(search.toLowerCase())) ?? [];
        return rows.length ? <Card key={group} className="overflow-hidden"><h3 className="flex items-center gap-2 border-b border-line bg-raised/40 px-5 py-3 text-sm font-semibold text-ink"><Settings2 size={16} className="text-brand" />{label}</h3><div className="divide-y divide-line">{rows.map(row => <div key={row.name} className="grid gap-3 px-5 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-center md:gap-5"><div><label htmlFor={`env-${row.name}`} className="break-all font-mono text-xs font-medium text-ink">{row.name}</label><p className="mt-1 flex items-center gap-1.5 text-[11px] text-subtle">{row.secret ? <EyeOff size={13} /> : row.configured ? <Check size={13} /> : null}{!row.editable ? t('Protégée', 'Protected') : Object.hasOwn(draft, row.name) ? t('Modification non enregistrée', 'Unsaved change') : row.pendingRestart ? t('Redémarrage requis', 'Restart required') : row.defaulted ? t('Par défaut', 'Default') : row.configured ? t('Renseignée', 'Configured') : t('Non renseignée', 'Not configured')}</p></div><div className="flex min-w-0 items-center gap-2">{row.options ? <select id={`env-${row.name}`} className="input min-w-0 flex-1 !rounded-lg" disabled={!canEdit || !row.editable} value={draft[row.name] ?? row.value ?? ''} onChange={e => change(row.name, e.target.value)}>{!row.value && !Object.hasOwn(draft, row.name) && <option value="">—</option>}{row.options.map(value => <option key={value} value={value}>{value}</option>)}</select> : <input id={`env-${row.name}`} className="input min-w-0 flex-1 !rounded-lg" type={row.secret ? 'password' : 'text'} autoComplete={row.secret ? 'new-password' : 'off'} spellCheck={false} disabled={!canEdit || !row.editable} maxLength={4096} value={draft[row.name] ?? (row.secret ? '' : row.value ?? '')} placeholder={row.secret && row.configured ? t('Valeur protégée — saisir pour remplacer', 'Protected value — enter to replace') : '—'} onChange={e => change(row.name, e.target.value)} />}
          {Object.hasOwn(draft, row.name) && <Button size="sm" variant="ghost" aria-label={t('Annuler la modification de ', 'Discard change to ') + row.name} onClick={() => setDraft(previous => { const next = { ...previous }; delete next[row.name]; return next; })}><X size={14} /></Button>}
          {canEdit && row.editable && row.secret && row.configured && !['DATABASE_URL', 'SQLITE_PATH'].includes(row.name) && <Button variant="ghost" size="sm" onClick={() => setDraft(previous => ({ ...previous, [row.name]: '' }))}>{Object.hasOwn(draft, row.name) && draft[row.name] === '' ? t('Sera effacée', 'Will be cleared') : t('Effacer', 'Clear')}</Button>}
        </div></div>)}</div></Card> : null;
      })}
      {api.data && !api.data.variables.some(v => v.name.toLowerCase().includes(search.toLowerCase())) && <Card className="p-8 text-center text-sm text-subtle">{t('Aucune variable ne correspond à cette recherche.', 'No variables match this search.')}</Card>}
    </>}
    {changes.length > 0 && <div className="sticky bottom-20 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand/30 bg-panel p-4 shadow-lg md:bottom-4"><p className="text-sm font-semibold text-ink">{changes.length} {t('modification(s) en attente', 'pending change(s)')}</p><div className="flex gap-2"><Button variant="ghost" disabled={busy} onClick={() => { setDraft({}); setError(''); }}>{t('Annuler', 'Discard')}</Button><Button disabled={!canEdit} onClick={() => { setError(''); setPassword(''); setConfirmation('update'); }}><Save size={15} />{t('Enregistrer dans .env', 'Save to .env')}</Button></div></div>}
    <dialog ref={dialog} onCancel={event => { event.preventDefault(); close(); }} aria-labelledby="environment-confirm-title" className="m-auto w-full max-w-lg rounded-2xl border border-line bg-panel p-6 text-ink shadow-xl backdrop:bg-black/60" style={{ maxWidth: 'min(500px, calc(100vw - 32px))' }}><form onSubmit={save} className="space-y-4"><h3 id="environment-confirm-title" className="font-display text-lg font-semibold">{confirmation === 'create' ? t('Confirmer la nouvelle variable', 'Confirm new variable') : t('Confirmer la configuration', 'Confirm configuration')}</h3><p className="text-sm text-subtle">{t('Ces variables seront mises à jour dans le .env du serveur. Le redémarrage des services restera à effectuer.', 'These variables will be updated in the server’s .env. Services will still need to be restarted.')}</p><ul className="max-h-40 overflow-y-auto rounded-lg bg-raised p-3 font-mono text-xs">{selectedChanges.map(name => <li className="break-all" key={name}>{name}</li>)}</ul><label className="block text-sm font-medium">{t('Votre mot de passe administrateur', 'Your administrator password')}<input autoFocus type="password" required maxLength={128} autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} disabled={busy} className="input mt-2 w-full" /></label>{error && <p role="alert" className="text-sm text-bad">{error}</p>}<div className="flex justify-end gap-2"><Button type="button" variant="ghost" disabled={busy} onClick={close}>{t('Annuler', 'Cancel')}</Button><Button type="submit" disabled={busy || !password}>{busy && <Loader2 size={15} className="animate-spin" />}{t('Confirmer et enregistrer', 'Confirm and save')}</Button></div></form></dialog>
  </div>;
}
