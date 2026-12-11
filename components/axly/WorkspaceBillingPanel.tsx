"use client";
import { useEffect, useState } from 'react';
import { Check, CreditCard, Loader2 } from 'lucide-react';
import { useApi, apiSend } from '@/lib/client';
import type { WorkspaceOverview } from '@/lib/workspace-types';
import { Button, Card } from '@/components/axly/ui';
import { cn } from '@/lib/utils';

const statuses: Record<string, string> = { configuration_pending: 'Prêt à choisir une offre', active: 'Abonnement actif', trialing: 'Essai en cours', past_due: 'Paiement à régulariser', canceled: 'Abonnement résilié', unpaid: 'Paiement non réglé', incomplete: 'Paiement à terminer', incomplete_expired: 'Paiement expiré', paused: 'Abonnement suspendu' };
export function WorkspaceBillingPanel({ slug }: { slug: string }) {
  const api = useApi<WorkspaceOverview>(`/api/workspaces/${slug}`);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [returned, setReturned] = useState(false);
  useEffect(() => {
    const checkout = new URLSearchParams(window.location.search).get('checkout');
    if (checkout === 'canceled') setNotice('Paiement interrompu. Vous pouvez reprendre votre choix quand vous le souhaitez.');
    if (checkout === 'complete') { setReturned(true); setNotice('Retour de Stripe reçu. Nous attendons la confirmation sécurisée du serveur.'); }
  }, []);
  useEffect(() => {
    if (!returned || ['active', 'trialing'].includes(api.data?.workspace.subscription_status ?? '')) return;
    let count = 0;
    const timer = window.setInterval(() => { if (++count > 15) { window.clearInterval(timer); return; } void api.reload(); }, 2000);
    return () => window.clearInterval(timer);
  }, [returned, slug, api.reload, api.data?.workspace.subscription_status]);
  const data = api.data;
  async function billing(action: string, plan?: string) {
    setBusy(true); setError('');
    try {
      const result = await apiSend<{ url?: string }>(`/api/workspaces/${slug}/billing`, 'POST', { action, plan, interval: 'month' });
      if (result.url) window.location.assign(result.url);
      else { setNotice('La session de paiement a été fermée.'); await api.reload(); }
    } catch (e) { setError(e instanceof Error ? e.message : 'Facturation indisponible.'); }
    finally { setBusy(false); }
  }
  if (!data) return <p className="p-5 text-sm text-subtle">{api.error ? 'Facturation indisponible. Actualisez la page.' : 'Chargement de votre abonnement…'}</p>;
  const confirmed = ['active', 'trialing'].includes(data.workspace.subscription_status);
  const existing = data.billing.hasSubscription && !['canceled', 'incomplete_expired'].includes(data.workspace.subscription_status);
  const owner = data.workspace.role === 'owner';
  const activePlan = data.plans.find(plan => plan.key === data.workspace.plan_key);
  return <div className="space-y-4">
    {error && <p role="alert" className="rounded-xl border border-bad/30 p-4 text-sm text-bad">{error}</p>}
    {notice && <div role="status" className="rounded-xl border border-line bg-raised p-4 text-sm">{returned && confirmed ? 'Votre abonnement est confirmé. Bienvenue dans Axly Teams !' : notice}{returned && !confirmed && <Button className="ml-3" size="sm" variant="ghost" onClick={() => void api.reload()}>Actualiser le statut</Button>}</div>}
    <Card className="p-5"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="flex items-center gap-2 font-semibold"><CreditCard size={18} className="text-brand" />Abonnement du workspace</h2><span className="rounded-full bg-raised px-3 py-1 text-xs font-semibold">{data.billing.mode === 'test' ? 'Stripe · Mode test' : 'Stripe · Paiements réels'}</span></div>
      <p className="mt-4 text-sm font-semibold">{statuses[data.workspace.subscription_status] ?? 'Confirmation en cours'} · {activePlan?.name}</p>
      {data.billing.mode === 'test' && <p className="mt-2 text-xs text-subtle">Les paiements de cet environnement sont simulés. Utilisez une carte de test Stripe.</p>}
      {data.billing.cancelAtPeriodEnd && <p className="mt-2 text-sm text-subtle">Résiliation programmée à la fin de la période en cours.</p>}
      {data.billing.currentPeriodEnd && <p className="mt-2 text-xs text-subtle">Fin de période : {new Date(data.billing.currentPeriodEnd).toLocaleDateString('fr-FR', { timeZone: 'UTC' })}</p>}
      {!data.billingReady && <p className="mt-3 text-sm text-subtle">Le paiement attend la configuration serveur de Stripe et de son webhook par l’administrateur.</p>}
      <p className="mt-3 text-xs text-subtle">{data.members.filter(member => member.status === 'active').length} membre(s) · Quota : {activePlan?.seat_limit ?? 'Non défini'}</p>
      {owner ? <div className="mt-4 flex flex-wrap gap-3"><Button variant="outline" size="sm" disabled={busy || !data.billingReady || !data.billing.hasCustomer} onClick={() => void billing('portal')}>Factures, offre et résiliation</Button>{data.billing.checkoutPending && <Button variant="ghost" size="sm" disabled={busy || !data.billingReady} onClick={() => void billing('cancel-checkout')}>Fermer le paiement en cours</Button>}</div> : <p className="mt-3 text-xs text-subtle">Seul un propriétaire du workspace peut gérer les paiements.</p>}
    </Card>
    <div className="grid gap-4 lg:grid-cols-3">{data.plans.map(offer => <Card key={offer.key} className={cn('flex flex-col p-5', offer.key === data.workspace.plan_key && confirmed && 'border-brand')}>
      <h3 className="font-display text-xl font-semibold">{offer.name}</h3><p className="mt-3 font-display text-2xl font-bold">{new Intl.NumberFormat('fr-FR', { style: 'currency', currency: offer.currency }).format(offer.monthly_amount / 100)}</p><p className="mt-1 text-xs text-subtle">par mois · par workspace</p>
      <ul className="my-5 flex-1 space-y-3 text-xs text-subtle">{(offer.key === 'starter' ? ['Bibliothèque privée', 'Avis et commentaires internes', 'Classements de l’espace de travail'] : offer.key === 'team' ? ['Toutes les fonctions Starter', 'Équipes et collections partagées', 'Badge Studio privé et statistiques'] : ['Toutes les fonctions Team', 'Permissions et journal d’audit', 'Exports et préparation SSO']).map(text => <li key={text} className="flex gap-2"><Check size={14} className="shrink-0 text-brand" />{text}</li>)}</ul>
      <Button variant={offer.key === data.workspace.plan_key ? 'outline' : 'primary'} disabled={busy || !owner || !data.billingReady || (!existing && !offer.monthly_price_id)} onClick={() => void billing(existing ? 'portal' : 'checkout', existing ? undefined : offer.key)}>{busy && <Loader2 size={14} className="animate-spin" />}{existing ? 'Gérer mon offre' : !offer.monthly_price_id ? 'Tarif bientôt disponible' : `Choisir ${offer.name}`}</Button>
    </Card>)}</div>
    <p className="text-xs leading-6 text-subtle">Axly Community reste gratuit. Résilier Teams conserve votre compte personnel et vos contributions publiques. Les paiements sont mensuels ; les offres annuelles ne sont pas proposées pour le moment.</p>
  </div>;
}
