"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Activity, Ban, Check, ChevronLeft, ChevronRight, History, KeyRound, Loader2, LogOut, Pencil, Plus, RefreshCw, Search, ShieldCheck, Users, X } from 'lucide-react';
import { useApi, apiSend } from '@/lib/client';
import { useI18n } from '@/lib/i18n';
import { useAppFeatures } from '@/components/axly/AppFeatures';
import { cn } from '@/lib/utils';
import { ACCOUNT_ROLES, type AccountRole, type ManagedAccount, type AccountsData } from '@/lib/account-types';
import { Button, Card } from '@/components/axly/ui';
import { PlatformOrganizationsPanel } from '@/components/axly/PlatformOrganizationsPanel';
import { ContributionsView } from '@/components/axly/ContributionsView';
import { Mail, Settings2 } from 'lucide-react';
import { MailAdminView } from '@/components/axly/MailAdminView';
import { EnvironmentPanel } from '@/components/axly/EnvironmentPanel';

type Tab = 'users' | 'roles' | 'history' | 'organizations' | 'contributions' | 'environment' | 'mail';
type DialogState = { action: 'create' | 'update' | 'reset-password' | 'suspend' | 'revoke-sessions'; user?: ManagedAccount };
const inputClass = 'input w-full !rounded-lg';
const PAGE_SIZE = 12;

export function AccountsView() {
  const { communityOnly } = useAppFeatures();
  const { t, lang } = useI18n();
  const api = useApi<AccountsData>('/api/accounts');
  const [tab, setTab] = useState<Tab>('users');
  useEffect(() => {
    const reveal = () => document.getElementById(`admin-tab-${tab}`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    reveal();
    window.addEventListener('resize', reveal);
    return () => window.removeEventListener('resize', reveal);
  }, [tab]);
  useEffect(() => {
    const sync = () => {
      const key = new URLSearchParams(window.location.search).get('tab');
      const allowed = ['users', 'roles', 'history', 'environment', 'mail', ...(!communityOnly ? ['organizations', 'contributions'] : [])];
      setTab(allowed.includes(key ?? '') ? key as Tab : 'users');
    };
    sync();
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [communityOnly]);
  function selectTab(next: Tab) {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === 'users') url.searchParams.delete('tab');
    else url.searchParams.set('tab', next);
    window.history.replaceState(window.history.state, '', url.pathname + url.search);
  }
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(0);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const users = useMemo(() => api.data?.users ?? [], [api.data]);
  const currentId = api.data?.currentUserId;
  const roleLabel = (value: AccountRole): string => lang === 'fr' ? value : ({ Administrateur: 'Administrator', Modérateur: 'Moderator', Contributeur: 'Contributor' })[value];
  const date = (value: string | null): string => value ? new Date(value).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : t('Jamais', 'Never');
  const filtered = useMemo(() => users.filter(user => (!role || user.role === role) && (!status || user.status === status) && `${user.name} ${user.email} ${user.team ?? ''}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())), [users, role, status, search]);
  const lastPage = Math.max(0, Math.ceil(filtered.length / PAGE_SIZE) - 1);
  const currentPage = Math.min(page, lastPage);
  const visibleUsers = filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  useEffect(() => { setPage(0); }, [search, role, status]);
  useEffect(() => {
    if (dialog && dialogRef.current && !dialogRef.current.open) {
      dialogRef.current.showModal();
      dialogRef.current.querySelector<HTMLInputElement>('input[name="name"], input[name="password"]')?.focus();
    }
    if (!dialog && dialogRef.current?.open) dialogRef.current.close();
  }, [dialog]);

  function openDialog(next: DialogState) { setError(''); setNotice(''); setDialog(next); }
  async function mutate(body: Record<string, unknown>, create = false): Promise<boolean> {
    setBusy(true); setError(''); setNotice('');
    try {
      await apiSend('/api/accounts', create ? 'POST' : 'PATCH', body);
      setDialog(null);
      setNotice(create ? t('Compte créé. Communiquez les identifiants au membre par un canal privé.', 'Account created. Share the credentials privately with the member.') : t('Modification enregistrée.', 'Changes saved.'));
      if (body.id === currentId && ['reset-password', 'revoke-sessions'].includes(String(body.action))) { window.location.assign('/login'); return true; }
      await api.reload();
      return true;
    } catch (e) { setError(e instanceof Error ? e.message : t('Une erreur est survenue.', 'Something went wrong.')); return false; }
    finally { setBusy(false); }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dialog || busy) return;
    const form = new FormData(event.currentTarget);
    const body: Record<string, unknown> = { id: dialog.user?.id, action: dialog.action };
    if (dialog.action === 'create' || dialog.action === 'update') {
      body.name = form.get('name');
      body.role = dialog.user && dialog.user.id === currentId ? dialog.user.role : form.get('role');
    }
    if (dialog.action === 'create') body.email = form.get('email');
    if (dialog.action === 'create' || dialog.action === 'reset-password') body.password = form.get('password');
    await mutate(body, dialog.action === 'create');
  }
  const tabs = [
    { key: 'users' as const, label: t('Utilisateurs', 'Users'), icon: Users },
    { key: 'roles' as const, label: t('Rôles et permissions', 'Roles and permissions'), icon: ShieldCheck },
    { key: 'history' as const, label: t('Journal d’administration', 'Administration log'), icon: History },
    { key: 'environment' as const, label: t('Environnement', 'Environment'), icon: Settings2 },
    { key: 'mail' as const, label: t('E-mails', 'Email'), icon: Mail },
    ...(!communityOnly ? [{ key: 'organizations' as const, label: t('Entreprises et offres', 'Organizations and plans'), icon: ShieldCheck },
    { key: 'contributions' as const, label: t('Contributions', 'Contributions'), icon: Activity }] : []),
  ];
  const eventLabel = (action: string): string => ({ 'environment-update-requested': t('Modification de configuration demandée', 'Environment update requested'), create: t('Compte créé', 'Account created'), update: t('Profil ou rôle modifié', 'Profile or role changed'), suspend: t('Compte suspendu', 'Account suspended'), activate: t('Compte réactivé', 'Account reactivated'), 'reset-password': t('Mot de passe réinitialisé', 'Password reset'), 'revoke-sessions': t('Sessions fermées', 'Sessions closed') })[action] ?? action;
  const dialogTitle = !dialog ? '' : ({ create: t('Nouvel utilisateur', 'New user'), update: t('Modifier le compte', 'Edit account'), 'reset-password': t('Réinitialiser le mot de passe', 'Reset password'), suspend: t('Suspendre ce compte ?', 'Suspend this account?'), 'revoke-sessions': t('Fermer toutes les sessions ?', 'Close all sessions?') })[dialog.action];

  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="font-display text-2xl font-bold tracking-tight text-ink md:text-[28px]">{t('Administration Axly', 'Axly administration')}</h1><p className="mt-1 text-[13.5px] text-subtle">{t('Les membres, les accès et les services de votre plateforme, au même endroit.', 'Your platform’s members, access and services, all in one place.')}</p></div>
      {tab === 'users' && <Button size="sm" onClick={() => openDialog({ action: 'create' })} disabled={api.loading || !!api.error}><Plus size={15} />{t('Nouvel utilisateur', 'New user')}</Button>}
    </div>
    <div className="overflow-x-auto border-b border-line"><div role="tablist" onKeyDown={event => {
      const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
      if (!keys.includes(event.key)) return;
      event.preventDefault();
      const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
      const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (current + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
      buttons[index]?.focus(); buttons[index]?.click();
    }} aria-label={t('Gestion des comptes', 'Account management')} className="flex min-w-max gap-1">{tabs.map(item => <button key={item.key} id={`admin-tab-${item.key}`} role="tab" tabIndex={tab === item.key ? 0 : -1} aria-selected={tab === item.key} aria-controls="accounts-panel" onClick={() => selectTab(item.key)} className={cn('inline-flex cursor-pointer items-center gap-2 border-b-2 px-3 py-2.5 text-[13px] font-semibold focus-visible:outline focus-visible:outline-brand', tab === item.key ? 'border-brand text-brand' : 'border-transparent text-subtle hover:text-ink')}><item.icon size={15} />{item.label}</button>)}</div></div>
    {notice && <p role="status" className="rounded-lg border border-[#B9D8C5] bg-[#F0F9F3] p-3 text-sm text-[#245D3B]">{notice}</p>}
    {!dialog && error && <p role="alert" className="rounded-lg border border-bad/30 bg-bad/5 p-3 text-sm text-bad">{error}</p>}
    {api.error ? <Card className="p-6 text-center"><p role="alert" className="mb-4 text-sm text-bad">{t('Impossible de charger les comptes. Vérifiez votre accès administrateur.', 'Cannot load accounts. Check your administrator access.')}</p><Button variant="outline" onClick={() => api.reload()}>{t('Réessayer', 'Try again')}</Button></Card> : <div id="accounts-panel" className="space-y-5" role="tabpanel" aria-labelledby={`admin-tab-${tab}`}>
      {tab === 'organizations' && <PlatformOrganizationsPanel />}
      {tab === 'contributions' && <ContributionsView />}
      {tab === 'environment' && <EnvironmentPanel />}
      {tab === 'mail' && <MailAdminView />}
    {tab === 'users' && <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {[{ label: t('Utilisateurs', 'Users'), value: users.length, icon: Users }, { label: t('Comptes actifs', 'Active accounts'), value: users.filter(u => u.status === 'active').length, icon: Check }, { label: t('Comptes suspendus', 'Suspended accounts'), value: users.filter(u => u.status === 'suspended').length, icon: Ban }, { label: t('Administrateurs actifs', 'Active administrators'), value: users.filter(u => u.role === 'Administrateur' && u.status === 'active').length, icon: ShieldCheck }].map(metric => <Card key={metric.label} className="p-4"><div className="flex items-center justify-between gap-2"><span className="text-xs text-subtle">{metric.label}</span><metric.icon size={17} className="text-brand" /></div><p className="mt-3 font-display text-2xl font-semibold text-ink tabular-nums">{api.loading ? '—' : metric.value}</p></Card>)}
    </div>}
      {tab === 'users' && <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <div className="relative min-w-[180px] flex-1"><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle" /><input aria-label={t('Rechercher un utilisateur', 'Search users')} placeholder={t('Rechercher un nom, un e-mail, une équipe…', 'Search a name, email or team…')} className={cn(inputClass, '!pl-9')} value={search} onChange={e => setSearch(e.target.value)} /></div>
          <select aria-label={t('Filtrer par rôle', 'Filter by role')} className="input !rounded-lg sm:!w-auto" value={role} onChange={e => setRole(e.target.value)}><option value="">{t('Tous les rôles', 'All roles')}</option>{ACCOUNT_ROLES.map(r => <option value={r} key={r}>{roleLabel(r)}</option>)}</select>
          <select aria-label={t('Filtrer par statut', 'Filter by status')} className="input !rounded-lg sm:!w-auto" value={status} onChange={e => setStatus(e.target.value)}><option value="">{t('Tous les statuts', 'All statuses')}</option><option value="active">{t('Actifs', 'Active')}</option><option value="suspended">{t('Suspendus', 'Suspended')}</option></select>
          <Button variant="ghost" size="sm" aria-label={t('Actualiser les comptes', 'Refresh accounts')} onClick={() => api.reload()} disabled={api.loading}><RefreshCw size={16} className={api.loading ? 'animate-spin' : ''} /></Button>
        </div>
        {api.loading ? <div className="flex items-center justify-center gap-2 p-12 text-sm text-subtle"><Loader2 size={18} className="animate-spin" />{t('Chargement des comptes…', 'Loading accounts…')}</div> : !filtered.length ? <div className="space-y-3 p-10 text-center"><Users size={28} className="mx-auto text-subtle" /><p className="text-sm text-subtle">{t('Aucun utilisateur ne correspond à ces filtres.', 'No users match these filters.')}</p><Button variant="outline" size="sm" onClick={() => { setSearch(''); setRole(''); setStatus(''); }}>{t('Réinitialiser les filtres', 'Clear filters')}</Button></div> : <div className="overflow-x-auto" tabIndex={0} aria-label={t('Liste des utilisateurs', 'User list')}>
          <table className="w-full min-w-[860px] text-left text-[13px]"><thead className="bg-raised text-xs text-subtle"><tr>{[t('Membre', 'Member'), t('Rôle', 'Role'), t('Statut', 'Status'), t('Dernière connexion', 'Last login'), t('Activité', 'Activity'), t('Actions', 'Actions')].map(label => <th key={label} scope="col" className="px-4 py-3 font-semibold">{label}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">{visibleUsers.map(user => <tr key={user.id} className="hover:bg-raised/50">
              <td className="px-4 py-4"><div className="flex items-center gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand/10 text-xs font-semibold text-brand">{user.name.split(/\s+/).slice(0, 2).map(n => n[0]).join('').toUpperCase()}</span><div><p className="font-semibold text-ink">{user.name} {user.id === currentId && <span className="ml-1 text-[10px] font-normal text-subtle">({t('vous', 'you')})</span>}</p><p className="mt-0.5 text-xs text-subtle">{user.email}</p>{user.team && <p className="mt-0.5 text-[11px] text-subtle">{user.team}</p>}</div></div></td>
              <td className="px-4 py-4"><span className={cn('inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold', user.role === 'Administrateur' ? 'border-brand/25 bg-brand/10 text-brand' : 'border-line text-ink')}>{roleLabel(user.role)}</span></td>
              <td className="px-4 py-4"><span className={cn('inline-flex items-center gap-1.5 text-xs', user.status === 'active' ? 'text-[#2B7750]' : 'text-[#A44C23]')}><span className="h-1.5 w-1.5 rounded-full bg-current" />{user.status === 'active' ? t('Actif', 'Active') : t('Suspendu', 'Suspended')}</span></td>
              <td className="whitespace-nowrap px-4 py-4 text-xs text-subtle">{date(user.last_login_at)}</td>
              <td className="whitespace-nowrap px-4 py-4 text-xs text-subtle"><p className="tabular-nums">{user.prompt_count} {t('prompts', 'prompts')}</p><p className="mt-1 tabular-nums">{user.session_count} {t('sessions', 'sessions')}</p></td>
              <td className="px-4 py-4"><div className="flex gap-1"><Action label={t(`Modifier ${user.name}`, `Edit ${user.name}`)} disabled={busy} onClick={() => openDialog({ action: 'update', user })}><Pencil size={15} /></Action><Action label={t(`Réinitialiser le mot de passe de ${user.name}`, `Reset password for ${user.name}`)} disabled={busy} onClick={() => openDialog({ action: 'reset-password', user })}><KeyRound size={15} /></Action><Action label={t(`Fermer les sessions de ${user.name}`, `Close sessions for ${user.name}`)} disabled={busy || !user.session_count} onClick={() => openDialog({ action: 'revoke-sessions', user })}><LogOut size={15} /></Action><Action label={user.status === 'active' ? t(`Suspendre ${user.name}`, `Suspend ${user.name}`) : t(`Réactiver ${user.name}`, `Reactivate ${user.name}`)} disabled={busy || user.id === currentId} onClick={() => user.status === 'active' ? openDialog({ action: 'suspend', user }) : void mutate({ id: user.id, action: 'activate' })}>{user.status === 'active' ? <Ban size={15} /> : <Check size={15} />}</Action></div></td>
            </tr>)}</tbody>
          </table>
        </div>}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-xs text-subtle"><span>{filtered.length} {t('utilisateur(s)', 'user(s)')} · {t('Page', 'Page')} {currentPage + 1} / {lastPage + 1}</span><div className="flex gap-2"><Button size="sm" variant="ghost" aria-label={t('Page précédente', 'Previous page')} disabled={!currentPage} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={16} /></Button><Button size="sm" variant="ghost" aria-label={t('Page suivante', 'Next page')} disabled={currentPage >= lastPage} onClick={() => setPage(currentPage + 1)}><ChevronRight size={16} /></Button></div></div>
      </Card>}
      {tab === 'roles' && <div className="space-y-5"><div className="grid gap-4 lg:grid-cols-3">{ACCOUNT_ROLES.map(r => <Card className="p-5" key={r}><div className="mb-4 flex items-center gap-2 text-brand"><ShieldCheck size={20} /><h2 className="font-display font-semibold text-ink">{roleLabel(r)}</h2></div><p className="text-sm leading-relaxed text-subtle">{r === 'Administrateur' ? t('Pilote la plateforme, les comptes, les rôles et les analyses.', 'Manages the platform, accounts, roles and analytics.') : r === 'Modérateur' ? (communityOnly ? t('Anime la communauté et valide les propositions.', 'Moderates the community and reviews proposals.') : t('Anime la communauté, valide les propositions et gère le Badge Studio.', 'Moderates the community, reviews proposals and manages the Badge Studio.')) : t('Explore, partage ses prompts et contribue à la communauté.', 'Explores, shares prompts and contributes to the community.')}</p><p className="mt-5 text-sm font-semibold text-ink tabular-nums">{users.filter(u => u.role === r).length} {t('membre(s)', 'member(s)')}</p><Button variant="outline" size="sm" className="mt-4" onClick={() => { setRole(r); setStatus(''); setSearch(''); setTab('users'); }}>{t('Gérer les membres', 'Manage members')}</Button></Card>)}</div>
        <Card className="overflow-hidden"><div className="border-b border-line p-4"><h2 className="font-semibold text-ink">{t('Permissions par rôle', 'Permissions by role')}</h2><p className="mt-1 text-xs text-subtle">{t('Les trois rôles métier sont fixes. Attribuez-les depuis la fiche d’un membre.', 'The three application roles are fixed. Assign them from a member’s account.')}</p></div><div className="overflow-x-auto"><table className="w-full min-w-[580px] text-left text-sm"><thead><tr className="bg-raised text-xs text-subtle"><th scope="col" className="p-4">{t('Fonctionnalité', 'Capability')}</th>{ACCOUNT_ROLES.map(r => <th scope="col" key={r} className="p-4 text-center">{roleLabel(r)}</th>)}</tr></thead><tbody className="divide-y divide-line">{[
          [t('Publier et gérer ses prompts', 'Publish and manage own prompts'), 0], [t('Donner des avis et commenter', 'Review and comment'), 0], [t('Modérer les prompts et les propositions', 'Moderate prompts and proposals'), 1], ...(!communityOnly ? [[t('Gérer le Badge Studio', 'Manage Badge Studio'), 1]] : []), [t('Renommer ou supprimer les catégories et modèles', 'Rename or delete categories and models'), 2], [t('Consulter les analyses', 'View analytics'), 2], [t('Gérer les utilisateurs et rôles', 'Manage users and roles'), 2],
        ].map(([label, minimum]) => <tr key={String(label)}><th scope="row" className="p-4 text-xs font-normal text-ink">{label}</th>{ACCOUNT_ROLES.map((r, index) => <td key={r} className="p-4 text-center">{index >= Number(minimum) ? <Check size={16} className="mx-auto text-[#2B7750]" aria-label={t('Autorisé', 'Allowed')} /> : <span className="text-subtle" aria-label={t('Non autorisé', 'Not allowed')}>—</span>}</td>)}</tr>)}</tbody></table></div></Card></div>}
      {tab === 'history' && <Card className="overflow-hidden"><div className="border-b border-line p-4"><h2 className="font-semibold text-ink">{t('Les 100 dernières actions', 'Latest 100 actions')}</h2><p className="mt-1 text-xs text-subtle">{t('Chaque changement de compte est enregistré, sans mot de passe ni jeton de session.', 'Account changes are recorded without passwords or session tokens.')}</p></div>{!api.data?.events.length ? <p className="p-10 text-center text-sm text-subtle">{t('Les prochaines actions d’administration apparaîtront ici.', 'Future administration actions will appear here.')}</p> : <ul className="divide-y divide-line">{api.data.events.map(event => <li key={event.id} className="flex items-start gap-3 p-4"><span className="rounded-lg bg-brand/10 p-2 text-brand"><Activity size={16} /></span><div className="min-w-0 flex-1"><p className="text-sm font-semibold text-ink">{eventLabel(event.action)}</p><p className="mt-1 break-all text-xs text-subtle">{event.target_email}</p><p className="mt-1 break-all text-xs text-subtle">{t('Par', 'By')} {event.actor_email} · {date(event.created_at)}</p>{event.detail && <p className="mt-1 text-xs text-subtle">{event.detail}</p>}</div></li>)}</ul>}</Card>}
    </div>}
    <dialog ref={dialogRef} onCancel={event => { event.preventDefault(); if (!busy) setDialog(null); }} aria-labelledby="account-dialog-title" className="m-auto w-full rounded-2xl border border-line bg-panel p-0 text-ink shadow-xl backdrop:bg-[#001E30]/60" style={{ maxWidth: 'min(540px, calc(100vw - 32px))' }}>
      {dialog && <form key={`${dialog.action}-${dialog.user?.id ?? 'new'}`} onSubmit={submit} className="p-6">
        <div className="mb-5 flex items-start justify-between gap-4"><div><h2 id="account-dialog-title" className="font-display text-xl font-semibold tracking-tight">{dialogTitle}</h2>{dialog.user && <p className="mt-1 break-all text-xs text-subtle">{dialog.user.email}</p>}</div><Button type="button" variant="ghost" size="sm" disabled={busy} aria-label={t('Fermer', 'Close')} onClick={() => setDialog(null)}><X size={18} /></Button></div>
        <fieldset disabled={busy} className="space-y-4">
          {(dialog.action === 'create' || dialog.action === 'update') && <><label className="block text-sm font-medium">{t('Nom complet', 'Full name')}<input autoFocus name="name" required minLength={2} maxLength={80} defaultValue={dialog.user?.name} className={cn(inputClass, 'mt-1.5')} autoComplete="name" /></label>{dialog.action === 'create' && <label className="block text-sm font-medium">{t('Adresse e-mail', 'Email address')}<input name="email" type="email" required maxLength={254} className={cn(inputClass, 'mt-1.5')} autoComplete="off" /></label>}<label className="block text-sm font-medium">{t('Rôle', 'Role')}<select name="role" defaultValue={dialog.user?.role ?? 'Contributeur'} disabled={dialog.user?.id === currentId} className={cn(inputClass, 'mt-1.5')}>{ACCOUNT_ROLES.map(r => <option value={r} key={r}>{roleLabel(r)}</option>)}</select></label>{dialog.user?.id === currentId && <p className="text-xs text-subtle">{t('Votre propre rôle est protégé.', 'Your own role is protected.')}</p>}</>}
          {(dialog.action === 'create' || dialog.action === 'reset-password') && <label className="block text-sm font-medium">{t('Nouveau mot de passe', 'New password')}<input name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" className={cn(inputClass, 'mt-1.5')} /><span className="mt-1.5 block text-xs font-normal text-subtle">{t('12 caractères minimum. À communiquer au membre par un canal privé.', 'At least 12 characters. Share privately with the member.')}</span></label>}
          {dialog.action === 'suspend' && <p className="text-sm leading-relaxed text-subtle">{t('Ce membre ne pourra plus se connecter et ses sessions seront fermées. Ses prompts, avis et contributions seront conservés. Vous pourrez réactiver le compte.', 'This member will no longer be able to sign in and their sessions will be closed. Their prompts, reviews and contributions are preserved. You can reactivate the account.')}</p>}
          {['reset-password', 'revoke-sessions'].includes(dialog.action) && <p className="text-sm leading-relaxed text-subtle">{dialog.user?.id === currentId ? t('Toutes vos sessions seront fermées, y compris celle-ci. Vous devrez vous reconnecter.', 'All your sessions will be closed, including this one. You will need to sign in again.') : t('Toutes les sessions de ce membre seront fermées. Il devra se reconnecter.', 'All this member’s sessions will be closed. They will need to sign in again.')}</p>}
          {dialog.action === 'update' && <p className="text-xs text-subtle">{t('Un changement de rôle ferme les sessions du membre. L’adresse e-mail sert d’identifiant et reste inchangée pour préserver ses contributions.', 'A role change closes the member’s sessions. Email remains unchanged to preserve their contributions.')}</p>}
          {error && <p role="alert" className="rounded-lg border border-bad/30 bg-bad/5 p-3 text-sm text-bad">{error}</p>}
          <div className="flex justify-end gap-2 border-t border-line pt-4"><Button type="button" variant="ghost" onClick={() => setDialog(null)}>{t('Annuler', 'Cancel')}</Button><Button type="submit" variant={dialog.action === 'suspend' ? 'danger' : 'primary'}>{busy && <Loader2 size={15} className="animate-spin" />}{dialog.action === 'create' ? t('Créer le compte', 'Create account') : t('Confirmer', 'Confirm')}</Button></div>
        </fieldset>
      </form>}
    </dialog>
  </div>;
}

function Action({ label, children, onClick, disabled }: { label: string; children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return <button type="button" title={label} aria-label={label} onClick={onClick} disabled={disabled} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-subtle hover:bg-raised hover:text-brand focus-visible:outline focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-30">{children}</button>;
}
