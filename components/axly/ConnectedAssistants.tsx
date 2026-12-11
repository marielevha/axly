"use client";
import { useState } from 'react';
import { useApi, apiSend } from '@/lib/client';
import { Button, Card } from '@/components/axly/ui';
const labels: Record<string, string> = { 'prompts:read': 'Prompts', 'favorites:read': 'Favoris', 'collections:read': 'Collections', 'private:read': 'Contenus privés et brouillons', 'prompts:write': 'Écriture Community (confirmation requise)', 'prompts:publish': 'Publication Community (confirmation requise)', 'teams:read': 'Lecture Teams', 'teams:write': 'Écriture Teams (confirmation requise)', 'teams:publish': 'Publication Teams (confirmation requise)' };
interface Connection { id: string; client_name: string; scope: string; created_at: string; expires_at: string; revoked_at: string | null; invalidated: boolean; workspaces: { id: string; name: string; slug: string }[] }
export function ConnectedAssistants() {
  const api = useApi<{ connections: Connection[] }>('/api/oauth/connections');
  const [busy, setBusy] = useState<string | null>(null), [error, setError] = useState(''), [notice, setNotice] = useState('');
  async function revoke(id: string) {
    setBusy(id); setError(''); setNotice('');
    try { await apiSend('/api/oauth/connections', 'DELETE', { id }); setNotice('Accès de l’assistant révoqué.'); await api.reload(); }
    catch { setError('Révocation impossible. Réessayez.'); } finally { setBusy(null); }
  }
  return <Card className="space-y-4 p-5"><h2 className="font-display text-base font-semibold">Assistants connectés</h2><p className="text-sm text-subtle">Les assistants disposent uniquement des droits accordés. Toute écriture ou publication demande votre confirmation dans Axly.</p>
    {api.loading && <p role="status" className="text-sm">Chargement…</p>}
    {api.error && <p role="alert" className="text-sm text-bad">Impossible de charger les connexions. <button className="underline" onClick={() => void api.reload()}>Réessayer</button></p>}
    {error && <p role="alert" className="text-sm text-bad">{error}</p>}{notice && <p role="status" className="text-sm text-brand">{notice}</p>}
    {api.data?.connections.length === 0 && <p className="text-sm text-subtle">Aucun assistant connecté. Lancez la connexion depuis votre client MCP avec l’adresse <code className="break-all">/api/mcp/personal</code>.</p>}
    {api.data?.connections.map(c => {
      const inactive = !!c.revoked_at || c.invalidated || Date.parse(c.expires_at) <= Date.now();
      return <div key={c.id} className="space-y-2 rounded-xl border border-line p-4">
        <p className="font-semibold">{c.client_name}</p>
        <p className="text-xs text-subtle">{c.scope.split(' ').map(s => labels[s] ?? s).join(' · ')}</p>
        {!!c.workspaces?.length && <p className="text-xs text-subtle">Entreprises : {c.workspaces.map(w => w.name).join(', ')}</p>}
        <p className="text-xs text-subtle">Autorisé le {new Date(c.created_at).toLocaleDateString()} · {c.revoked_at ? 'Révoqué' : c.invalidated ? 'Invalidé par un changement de mot de passe' : inactive ? 'Expiré' : `Expire le ${new Date(c.expires_at).toLocaleDateString()}`}</p>
        {!inactive && <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void revoke(c.id)}>{busy === c.id ? 'Révocation…' : 'Révoquer l’accès'}</Button>}
      </div>;
    })}
  </Card>;
}
