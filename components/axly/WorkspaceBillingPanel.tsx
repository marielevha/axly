"use client";
import { useI18n } from "@/lib/i18n";

import { translate } from "@/lib/translations";

import { useEffect, useState } from 'react';
import { Check, CreditCard, Loader2 } from 'lucide-react';
import { useApi, apiSend } from '@/lib/client';
import type { WorkspaceOverview } from '@/lib/workspace-types';
import { Button, Card } from '@/components/axly/ui';
import { cn } from '@/lib/utils';


export function WorkspaceBillingPanel({ slug }: { slug: string }) {
  const { lang } = useI18n();
  const statuses: Record<string, string> = { configuration_pending: translate(lang, "components.axly.WorkspaceBillingPanel.ready.to.choose.a.plan"), active: 'Abonnement actif', trialing: translate(lang, "lib.i18n.trial.in.progress"), past_due: translate(lang, "lib.i18n.payment.overdue"), canceled: translate(lang, "components.axly.WorkspaceBillingPanel.subscription.canceled"), unpaid: translate(lang, "components.axly.WorkspaceBillingPanel.payment.unpaid"), incomplete: translate(lang, "lib.i18n.incomplete.payment"), incomplete_expired: translate(lang, "lib.i18n.payment.expired"), paused: 'Abonnement suspendu' };


  const api = useApi<WorkspaceOverview>(`/api/workspaces/${slug}`);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [returned, setReturned] = useState(false);
  useEffect(() => {
    const checkout = new URLSearchParams(window.location.search).get('checkout');
    if (checkout === 'canceled') setNotice(translate(lang, "components.axly.WorkspaceBillingPanel.payment.interrupted.you.can.choose.your.plan.again"));
    if (checkout === 'complete') { setReturned(true); setNotice(translate(lang, "components.axly.WorkspaceBillingPanel.returned.from.stripe.waiting.for.secure.server.confirmation")); }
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
      else { setNotice(translate(lang, "components.axly.WorkspaceBillingPanel.the.checkout.session.has.been.closed")); await api.reload(); }
    } catch (e) { setError(e instanceof Error ? e.message : translate(lang, "components.axly.WorkspaceBillingPanel.billing.unavailable")); }
    finally { setBusy(false); }
  }
  if (!data) return <p className="p-5 text-sm text-subtle">{api.error ? translate(lang, "components.axly.WorkspaceBillingPanel.billing.unavailable.refresh.the.page") : translate(lang, "components.axly.WorkspaceBillingPanel.loading.your.subscription")}</p>;
  const confirmed = ['active', 'trialing'].includes(data.workspace.subscription_status);
  const existing = data.billing.hasSubscription && !['canceled', 'incomplete_expired'].includes(data.workspace.subscription_status);
  const owner = data.workspace.role === 'owner';
  const activePlan = data.plans.find(plan => plan.key === data.workspace.plan_key);
  return <div className="space-y-4">
    {error && <p role="alert" className="rounded-xl border border-bad/30 p-4 text-sm text-bad">{error}</p>}
    {notice && <div role="status" className="rounded-xl border border-line bg-raised p-4 text-sm">{returned && confirmed ? translate(lang, "components.axly.WorkspaceBillingPanel.your.subscription.is.confirmed.welcome.to.axly.teams") : notice}{returned && !confirmed && <Button className="ml-3" size="sm" variant="ghost" onClick={() => void api.reload()}>{translate(lang, "components.axly.SupportThanks.refresh.status")}</Button>}</div>}
    <Card className="p-5"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="flex items-center gap-2 font-semibold"><CreditCard size={18} className="text-brand" />{translate(lang, "components.axly.WorkspaceBillingPanel.workspace.subscription")}</h2><span className="rounded-full bg-raised px-3 py-1 text-xs font-semibold">{data.billing.mode === 'test' ? translate(lang, "components.axly.WorkspaceBillingPanel.stripe.test.mode") : translate(lang, "components.axly.WorkspaceBillingPanel.stripe.live.payments")}</span></div>
      <p className="mt-4 text-sm font-semibold">{statuses[data.workspace.subscription_status] ?? translate(lang, "components.axly.WorkspaceBillingPanel.confirmation.pending")} · {activePlan?.name}</p>
      {data.billing.mode === 'test' && <p className="mt-2 text-xs text-subtle">{translate(lang, "components.axly.WorkspaceBillingPanel.payments.in.this.environment.are.simulated.use.a")}</p>}
      {data.billing.cancelAtPeriodEnd && <p className="mt-2 text-sm text-subtle">{translate(lang, "components.axly.WorkspaceBillingPanel.cancellation.scheduled.for.the.end.of.the.current")}</p>}
      {data.billing.currentPeriodEnd && <p className="mt-2 text-xs text-subtle">{translate(lang, "components.axly.WorkspaceBillingPanel.period.end")}{" "}{new Date(data.billing.currentPeriodEnd).toLocaleDateString('fr-FR', { timeZone: 'UTC' })}</p>}
      {!data.billingReady && <p className="mt-3 text-sm text-subtle">{translate(lang, "components.axly.WorkspaceBillingPanel.payment.is.waiting.for.the.administrator.to.configure")}</p>}
      <p className="mt-3 text-xs text-subtle">{data.members.filter(member => member.status === 'active').length} {" "}{translate(lang, "components.axly.WorkspaceBillingPanel.member.s.limit")}{" "}{activePlan?.seat_limit ?? translate(lang, "components.axly.WorkspaceBillingPanel.not.set")}</p>
      {owner ? <div className="mt-4 flex flex-wrap gap-3"><Button variant="outline" size="sm" disabled={busy || !data.billingReady || !data.billing.hasCustomer} onClick={() => void billing('portal')}>{translate(lang, "components.axly.WorkspaceBillingPanel.invoices.plan.and.cancellation")}</Button>{data.billing.checkoutPending && <Button variant="ghost" size="sm" disabled={busy || !data.billingReady} onClick={() => void billing('cancel-checkout')}>{translate(lang, "components.axly.WorkspaceBillingPanel.close.pending.checkout")}</Button>}</div> : <p className="mt-3 text-xs text-subtle">{translate(lang, "components.axly.WorkspaceBillingPanel.only.a.workspace.owner.can.manage.payments")}</p>}
    </Card>
    <div className="grid gap-4 lg:grid-cols-3">{data.plans.map(offer => <Card key={offer.key} className={cn('flex flex-col p-5', offer.key === data.workspace.plan_key && confirmed && 'border-brand')}>
      <h3 className="font-display text-xl font-semibold">{offer.name}</h3><p className="mt-3 font-display text-2xl font-bold">{new Intl.NumberFormat('fr-FR', { style: 'currency', currency: offer.currency }).format(offer.monthly_amount / 100)}</p><p className="mt-1 text-xs text-subtle">{translate(lang, "components.axly.WorkspaceBillingPanel.per.month.per.workspace")}</p>
      <ul className="my-5 flex-1 space-y-3 text-xs text-subtle">{(offer.key === 'starter' ? [translate(lang, "components.axly.WorkspaceBillingPanel.private.library"), 'Avis et commentaires internes', 'Classements de l’espace de travail'] : offer.key === 'team' ? ['Toutes les fonctions Starter', translate(lang, "components.axly.WorkspaceBillingPanel.teams.and.shared.collections"), translate(lang, "components.axly.WorkspaceBillingPanel.private.badge.studio.and.analytics")] : ['Toutes les fonctions Team', 'Permissions et journal d’audit', translate(lang, "components.axly.WorkspaceBillingPanel.exports.and.sso.preparation")]).map(text => <li key={text} className="flex gap-2"><Check size={14} className="shrink-0 text-brand" />{text}</li>)}</ul>
      <Button variant={offer.key === data.workspace.plan_key ? 'outline' : 'primary'} disabled={busy || !owner || !data.billingReady || (!existing && !offer.monthly_price_id)} onClick={() => void billing(existing ? 'portal' : 'checkout', existing ? undefined : offer.key)}>{busy && <Loader2 size={14} className="animate-spin" />}{existing ? translate(lang, "components.axly.WorkspaceBillingPanel.manage.my.plan") : !offer.monthly_price_id ? translate(lang, "components.axly.WorkspaceBillingPanel.price.available.soon") : `Choisir ${offer.name}`}</Button>
    </Card>)}</div>
    <p className="text-xs leading-6 text-subtle">{translate(lang, "components.axly.WorkspaceBillingPanel.axly.community.stays.free.cancelling.teams.preserves.your")}</p>
  </div>;
}
