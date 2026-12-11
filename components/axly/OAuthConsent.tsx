"use client";
import { useEffect, useState } from 'react';
import { Card, Button } from '@/components/axly/ui';
import { AxlyMascot } from '@/components/axly/AxlyMascot';
import { useI18n, tWorkspaceRole } from '@/lib/i18n';
import { mcpUiError } from '@/lib/mcp-localization';

const labels: Record<string, string> = {
  'prompts:read': 'Mes prompts publics', 'favorites:read': 'Mes favoris', 'collections:read': 'Mes collections',
  'private:read': 'Inclure mes prompts privés et mes brouillons',
  'prompts:write': 'Créer et modifier mes prompts Community, après confirmation dans Axly',
  'prompts:publish': 'Publier mes prompts Community, après confirmation dans Axly',
  'teams:read': 'Lire les entreprises sélectionnées ci-dessous',
  'teams:write': 'Créer et modifier mes prompts Teams, après confirmation dans Axly',
  'teams:publish': 'Publier mes prompts Teams, après confirmation dans Axly',
};
interface Consent { requestId: string; clientName: string; redirectUri: string; scopes: string[]; userName: string; workspaces: { id: string; name: string; slug: string; role: string }[] }
export function OAuthConsent() {
  const { lang } = useI18n();
  const [data, setData] = useState<Consent | null>(null), [scopes, setScopes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [workspaceIds, setWorkspaceIds] = useState<string[]>([]);
  async function load() {
    setError('');
    try {
      const res = await fetch('/api/oauth/authorize' + window.location.search, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
      if (res.status === 401) { window.location.assign('/login?next=' + encodeURIComponent(window.location.pathname + window.location.search)); return; }
      if (!res.ok) throw Error('Cette demande est invalide ou le service est indisponible. Relancez la connexion depuis votre assistant.');
      const value = await res.json() as Consent; setData(value); setScopes(value.scopes.filter(s => s !== 'private:read' && !s.endsWith(':write') && !s.endsWith(':publish') && !s.startsWith('teams:'))); setWorkspaceIds([]);
    } catch (e) { setError(mcpUiError(e, lang)); }
  }
  useEffect(() => { void load(); }, []);
  async function decide(decision: 'allow' | 'deny') {
    if (!data) return; setBusy(true); setError('');
    try {
      const res = await fetch('/api/oauth/authorize', { method: 'POST', signal: AbortSignal.timeout(20000), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ requestId: data.requestId, decision, scope: scopes.join(' '), workspaceIds }) });
      if (!res.ok) throw Error('Autorisation impossible ou expirée. Relancez la connexion depuis votre assistant.');
      const value = await res.json(); window.location.assign(value.redirect);
    } catch (e) { setError(mcpUiError(e, lang)); setBusy(false); }
  }
  return <main className="min-h-screen bg-paper px-4 py-12"><Card className="mx-auto max-w-xl space-y-5 p-6">
    <AxlyMascot variant="wave" size={72} /><h1 className="font-display text-2xl font-bold text-ink">Connecter un assistant à Axly</h1>
    <p className="text-sm text-subtle">Vous gardez le contrôle. Aucun mot de passe n’est transmis à l’assistant. Les écritures et publications demandent une autorisation supplémentaire et une confirmation dans Axly pour chaque action.</p>
    {error && <p role="alert" className="text-sm text-bad">{error} <button className="underline" onClick={() => void load()}>Réessayer</button></p>}
    {!data && !error && <p role="status">Chargement de la demande…</p>}
    {data && <><div className="rounded-xl border border-line p-4"><p className="font-semibold">{data.clientName}</p><p className="break-all text-sm text-subtle">Destination : {new URL(data.redirectUri).origin}</p><p className="mt-2 text-xs text-subtle">Le nom est fourni par l’application, sans certification par Axly. N’autorisez que l’assistant dont vous avez initié la connexion.</p></div>
      <p className="text-sm">Compte : <strong>{data.userName}</strong> · Axly Community</p>
      <fieldset disabled={busy} className="space-y-3"><legend className="mb-3 font-semibold">Droits à autoriser</legend>{data.scopes.map(scope => <label key={scope} className="flex items-start gap-3 rounded-xl border border-line p-3 text-sm"><input type="checkbox" checked={scopes.includes(scope)} disabled={['teams:write','teams:publish'].includes(scope) && !scopes.includes('teams:read')} onChange={e => { const checked = e.target.checked; setScopes(current => checked ? [...current, scope] : current.filter(s => s !== scope && !(scope === 'teams:read' && s.startsWith('teams:')))); if (scope === 'teams:read' && !checked) setWorkspaceIds([]); }} className="mt-1" /><span>{labels[scope]}{scope === 'private:read' && <span className="mt-1 block text-xs text-subtle">Ces contenus pourront être envoyés à l’assistant choisi. Cette option est désactivée par défaut.</span>}</span></label>)}</fieldset>
      {scopes.includes('teams:read') && <fieldset disabled={busy} className="space-y-3 rounded-xl border border-line p-4"><legend className="font-semibold">Entreprises autorisées</legend>{data.workspaces.map(w => <label key={w.id} className="flex items-start gap-3 text-sm"><input type="checkbox" checked={workspaceIds.includes(w.id)} onChange={e => setWorkspaceIds(current => e.target.checked ? [...current,w.id] : current.filter(id => id !== w.id))} /><span>{w.name} <span className="text-subtle">({tWorkspaceRole(w.role, lang)})</span></span></label>)}{!data.workspaces.length && <p className="text-sm text-subtle">Aucune entreprise accessible. Désélectionnez le droit Teams pour continuer avec Community.</p>}</fieldset>}
      <p className="text-xs text-subtle">Autorisation de 30 jours maximum, révocable depuis Paramètres → Assistants connectés. Les écritures, les publications, les accès privés et les entreprises sont désactivés par défaut.</p>
      <div className="flex flex-wrap gap-3"><Button disabled={busy || !scopes.some(s => s !== 'private:read') || scopes.includes('teams:read') && !workspaceIds.length} onClick={() => void decide('allow')}>{busy ? 'Traitement…' : 'Autoriser les droits sélectionnés'}</Button><Button variant="outline" disabled={busy} onClick={() => void decide('deny')}>Refuser</Button></div></>}
  </Card></main>;
}
