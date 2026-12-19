"use client";
import { useI18n } from "@/lib/i18n";

import { PaddlePrice } from '@/components/axly/PaddlePrice';
import { WorkspacePlanFeatures } from '@/components/axly/WorkspacePlanFeatures';
import { translate } from "@/lib/translations";

import { useEffect, useRef, useState } from 'react';
import { Check, CreditCard, Loader2 } from 'lucide-react';
import { useApi, apiSend } from '@/lib/client';
import type { WorkspaceOverview, WorkspaceBillingResult } from '@/lib/workspace-types';
import { CreemCheckoutDialog, type CreemCheckoutSession } from '@/components/axly/CreemCheckoutDialog';
import { Button, Card } from '@/components/axly/ui';
import { cn } from '@/lib/utils';


export function WorkspaceBillingPanel({ slug }: { slug: string }) {
  const { lang } = useI18n();
  const statuses: Record<string, string> = { configuration_pending: translate(lang, "components.axly.WorkspaceBillingPanel.ready.to.choose.a.plan"), active: translate(lang,'billing.status.active'), trialing: translate(lang, "lib.i18n.trial.in.progress"), past_due: translate(lang, "lib.i18n.payment.overdue"), canceled: translate(lang, "components.axly.WorkspaceBillingPanel.subscription.canceled"), unpaid: translate(lang, "components.axly.WorkspaceBillingPanel.payment.unpaid"), incomplete: translate(lang, "lib.i18n.incomplete.payment"), incomplete_expired: translate(lang, "lib.i18n.payment.expired"), paused: translate(lang,'billing.status.paused') };


  const api = useApi<WorkspaceOverview>(`/api/workspaces/${slug}`);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [returned, setReturned] = useState(false);
  const [awaitingPlan,setAwaitingPlan] = useState<string>();
  const [checkout,setCheckout] = useState<CreemCheckoutSession | null>(null);
  const [checkoutAttempted,setCheckoutAttempted] = useState(false);
  const autoOpened = useRef(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('created') === '1') setNotice(translate(lang,'billing.workspace.created'));
    const checkout = new URLSearchParams(window.location.search).get('checkout');
    if (checkout === 'canceled') setNotice(translate(lang, "components.axly.WorkspaceBillingPanel.payment.interrupted.you.can.choose.your.plan.again"));
    if (checkout === 'unavailable') setNotice(translate(lang,'billing.onboarding.unavailable'));
    if (checkout === 'complete') { setReturned(true); setNotice(translate(lang, "components.axly.WorkspaceBillingPanel.returned.from.stripe.waiting.for.secure.server.confirmation")); }
  }, []);
  useEffect(() => {
    if (!returned || (['active', 'trialing'].includes(api.data?.workspace.subscription_status ?? '') && (!awaitingPlan || api.data?.workspace.plan_key === awaitingPlan))) return;
    let count = 0;
    const timer = window.setInterval(() => { if (++count > 15) { window.clearInterval(timer); return; } void api.reload(); }, 2000);
    return () => window.clearInterval(timer);
  }, [returned, slug, api.reload, api.data?.workspace.subscription_status, api.data?.workspace.plan_key, awaitingPlan]);
  const data = api.data;
  async function billing(action: string, plan?: string) {
    setBusy(true); setError('');
    try {
      const result = await apiSend<WorkspaceBillingResult>(`/api/workspaces/${slug}/billing`, 'POST', { action, plan, interval: 'month', ...(action === 'change-plan' ? {confirm:true,currentPlan:api.data?.workspace.plan_key} : {}) });
      if (result.url && action === 'checkout' && result.provider === 'creem' && data) {
        setReturned(false); setAwaitingPlan(undefined); setCheckoutAttempted(true);
        setCheckout({url:result.url,mode:data.billing.mode,workspaceName:data.workspace.name,planName:data.plans.find(p=>p.key===plan)?.name??String(plan)});
      }
      else if (result.url) window.location.assign(result.url);
      else if (result.pending) { setAwaitingPlan(plan); setReturned(true); setNotice(translate(lang,'billing.creem.pendingChange')); await api.reload(); }
      else { setNotice(translate(lang, "components.axly.WorkspaceBillingPanel.the.checkout.session.has.been.closed")); await api.reload(); }
    } catch (e) { setError(e instanceof Error ? e.message : translate(lang, "components.axly.WorkspaceBillingPanel.billing.unavailable")); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    if (autoOpened.current || !data?.billingReady || data.billing.provider !== 'creem' || data.workspace.role !== 'owner' || data.billing.hasSubscription || new URLSearchParams(window.location.search).get('checkout') !== 'embedded') return;
    autoOpened.current = true;
    const url = new URL(window.location.href); url.searchParams.delete('checkout');
    window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
    void billing('checkout',data.workspace.plan_key);
  },[data?.billingReady,data?.workspace.id,data?.workspace.plan_key]);
  useEffect(() => {
    if (!returned && !checkoutAttempted) return;
    const refresh = () => { void api.refresh(); };
    window.addEventListener('focus',refresh);
    return () => window.removeEventListener('focus',refresh);
  },[returned,checkoutAttempted,api.refresh]);
  useEffect(() => {
    if (checkoutAttempted && ['active','trialing'].includes(data?.workspace.subscription_status??'')) setReturned(true);
  },[checkoutAttempted,data?.workspace.subscription_status]);
  if (!data) return <p className="p-5 text-sm text-subtle">{api.error ? translate(lang, "components.axly.WorkspaceBillingPanel.billing.unavailable.refresh.the.page") : translate(lang, "components.axly.WorkspaceBillingPanel.loading.your.subscription")}</p>;
  const confirmed = ['active', 'trialing'].includes(data.workspace.subscription_status);
  const existing = data.billing.hasSubscription && !['canceled', 'incomplete_expired'].includes(data.workspace.subscription_status);
  const owner = data.workspace.role === 'owner';
  const waiting = returned && (!confirmed || Boolean(awaitingPlan && data.workspace.plan_key !== awaitingPlan));
  const activePlan = data.plans.find(plan => plan.key === data.workspace.plan_key);
  return <div className="space-y-4">
    {checkout && <CreemCheckoutDialog session={checkout} onComplete={()=>{
      setCheckout(null); setReturned(true);
      setNotice(translate(lang,'components.axly.WorkspaceBillingPanel.returned.from.stripe.waiting.for.secure.server.confirmation'));
      void api.refresh();
    }} onDismiss={()=>{setCheckout(null);setNotice(translate(lang,'billing.embed.closed'));void api.refresh();}} />}
    {error && <p role="alert" className="rounded-xl border border-bad/30 p-4 text-sm text-bad">{error}</p>}
    {notice && <div role="status" className="rounded-xl border border-line bg-raised p-4 text-sm">{returned && confirmed && !waiting ? translate(lang, "components.axly.WorkspaceBillingPanel.your.subscription.is.confirmed.welcome.to.axly.teams") : notice}{waiting && <Button className="ml-3" size="sm" variant="ghost" onClick={() => void api.reload()}>{translate(lang, "components.axly.SupportThanks.refresh.status")}</Button>}</div>}
    <Card className="p-5"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="flex items-center gap-2 font-semibold"><CreditCard size={18} className="text-brand" />{translate(lang, "components.axly.WorkspaceBillingPanel.workspace.subscription")}</h2><span className="rounded-full bg-raised px-3 py-1 text-xs font-semibold">{data.billing.mode === 'test' ? translate(lang, "components.axly.WorkspaceBillingPanel.stripe.test.mode") : translate(lang, "components.axly.WorkspaceBillingPanel.stripe.live.payments")}</span></div>
      <p className="mt-4 text-sm font-semibold">{statuses[data.workspace.subscription_status] ?? translate(lang, "components.axly.WorkspaceBillingPanel.confirmation.pending")} · {activePlan?.name}</p>
      {!existing && activePlan && <div className="mt-4 rounded-xl border border-line p-4"><p className="text-sm font-semibold">{translate(lang,'billing.onboarding.selected',{name:activePlan.name})}</p><p className="my-2 text-xl font-bold"><PaddlePrice priceId={activePlan.monthly_price_id} fallback={new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : 'en-US',{style:'currency',currency:activePlan.currency}).format(activePlan.monthly_amount/100)} /></p><p className="mb-4 text-xs text-subtle">{translate(lang,'components.axly.WorkspaceBillingPanel.per.month.per.workspace')}</p><WorkspacePlanFeatures plan={activePlan.key} /><Button className="mt-4" disabled={busy || Boolean(awaitingPlan && waiting) || !owner || !data.billingReady || !activePlan.monthly_price_id} onClick={()=>void (returned ? api.reload() : billing('checkout',activePlan.key))}>{busy && <Loader2 size={14} className="animate-spin" />}{translate(lang,returned ? 'billing.onboarding.checkStatus' : 'billing.onboarding.resume')}</Button></div>}
      {data.billing.mode === 'test' && <p className="mt-2 text-xs text-subtle">{translate(lang, "components.axly.WorkspaceBillingPanel.payments.in.this.environment.are.simulated.use.a")}</p>}
      {data.billing.cancelAtPeriodEnd && <p className="mt-2 text-sm text-subtle">{translate(lang, "components.axly.WorkspaceBillingPanel.cancellation.scheduled.for.the.end.of.the.current")}</p>}
      {data.billing.currentPeriodEnd && <p className="mt-2 text-xs text-subtle">{translate(lang, "components.axly.WorkspaceBillingPanel.period.end")}{" "}{new Date(data.billing.currentPeriodEnd).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-US', { timeZone: 'UTC' })}</p>}
      <p className="mt-2 text-xs text-subtle">{translate(lang,'billing.provider',{name:data.billing.provider === 'creem' ? 'Creem' : data.billing.provider === 'paddle' ? 'Paddle' : 'Stripe'})}</p>
      {data.billing.providerMismatch && <p role="status" className="mt-3 text-sm text-subtle">{translate(lang,'billing.creem.binding')}</p>}
      {!data.billingReady && <p className="mt-3 text-sm text-subtle">{translate(lang, "components.axly.WorkspaceBillingPanel.payment.is.waiting.for.the.administrator.to.configure")}</p>}
      {data.billing.checkoutPending && data.billing.provider === 'creem' && <p className="mt-3 text-xs leading-6 text-subtle">{translate(lang,'billing.creem.pending')}</p>}
      <p className="mt-3 text-xs text-subtle">{data.members.filter(member => member.status === 'active').length} {" "}{translate(lang, "components.axly.WorkspaceBillingPanel.member.s.limit")}{" "}{activePlan?.seat_limit ?? translate(lang, "components.axly.WorkspaceBillingPanel.not.set")}</p>
      {owner ? <div className="mt-4 flex flex-wrap gap-3"><Button variant="outline" size="sm" disabled={busy || !data.billingReady || !data.billing.hasCustomer} onClick={() => void billing('portal')}>{translate(lang, "components.axly.WorkspaceBillingPanel.invoices.plan.and.cancellation")}</Button>{data.billing.checkoutPending && data.billing.provider !== 'creem' && <Button variant="ghost" size="sm" disabled={busy || !data.billingReady} onClick={() => void billing('cancel-checkout')}>{translate(lang, "components.axly.WorkspaceBillingPanel.close.pending.checkout")}</Button>}</div> : <p className="mt-3 text-xs text-subtle">{translate(lang, "components.axly.WorkspaceBillingPanel.only.a.workspace.owner.can.manage.payments")}</p>}
    </Card>
    {existing && <div className="grid gap-4 lg:grid-cols-2">{data.plans.map(offer => <Card key={offer.key} className={cn('flex flex-col p-5', offer.key === data.workspace.plan_key && confirmed && 'border-brand')}>
      <h3 className="font-display text-xl font-semibold">{offer.name}</h3><p className="mt-3 font-display text-2xl font-bold"><PaddlePrice priceId={offer.monthly_price_id} fallback={new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : 'en-US', { style: 'currency', currency: offer.currency }).format(offer.monthly_amount / 100)} /></p><p className="mt-1 text-xs text-subtle">{translate(lang, "components.axly.WorkspaceBillingPanel.per.month.per.workspace")}</p>
      <WorkspacePlanFeatures plan={offer.key} className="my-5 flex-1" />
      <Button variant={offer.key === data.workspace.plan_key ? 'outline' : 'primary'} disabled={busy || Boolean(awaitingPlan && waiting) || !owner || !data.billingReady || (!existing && !offer.monthly_price_id)} onClick={() => { if (existing && data.billing.provider === 'creem' && offer.key !== data.workspace.plan_key) { if (window.confirm(translate(lang,'billing.creem.changeConfirm',{name:offer.name,price:new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : 'en-US',{style:'currency',currency:offer.currency}).format(offer.monthly_amount/100)}))) void billing('change-plan',offer.key); } else void billing(existing ? 'portal' : 'checkout',existing ? undefined : offer.key); }}>{busy && <Loader2 size={14} className="animate-spin" />}{existing && data.billing.provider === 'creem' && offer.key !== data.workspace.plan_key ? translate(lang,'billing.creem.changeAction',{name:offer.name}) : existing ? translate(lang, "components.axly.WorkspaceBillingPanel.manage.my.plan") : !offer.monthly_price_id ? translate(lang, "components.axly.WorkspaceBillingPanel.price.available.soon") : translate(lang, 'workspace.plans.choose', { name: offer.name })}</Button>
    </Card>)}</div>}
    <p className="text-xs leading-6 text-subtle">{translate(lang, "components.axly.WorkspaceBillingPanel.axly.community.stays.free.cancelling.teams.preserves.your")}</p>
  </div>;
}
