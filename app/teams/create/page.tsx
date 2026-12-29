"use client";
import { translate } from "@/lib/translations";

import { useState, useEffect, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Check, LockKeyhole, Sparkles } from 'lucide-react';
import { useApi, apiSend } from '@/lib/client';
import { Button, Card } from '@/components/axly/ui';
import { AxlyLogo, AxlyMascot } from '@/components/axly/AxlyMascot';
import type { PlanKey, WorkspacePlan, WorkspaceSummary, WorkspaceBillingResult } from '@/lib/workspace-types';
import { PaddlePrice } from '@/components/axly/PaddlePrice';
import { WorkspacePlanFeatures } from '@/components/axly/WorkspacePlanFeatures';
import { useI18n } from '@/lib/i18n';
import { createWorkspaceAndOpenCheckout } from '@/lib/workspace-onboarding';
import { WorkspaceColorPreview } from '@/components/axly/WorkspaceColorPreview';
import { WorkspaceAddressField } from '@/components/axly/WorkspaceAddressField';
import { workspaceSlugFromName } from '@/lib/workspace-slugs';
import { useWorkspaceSlugAvailability } from '@/lib/use-workspace-slug-availability';
import { ApiError } from '@/lib/api-request';
import { validPlan } from '@/lib/workspace-plans';
export default function CreateTeamPage() {
  return <><CreateTeamForm /></>;
}
function CreateTeamForm() {
  const { t, lang } = useI18n();
  const api = useApi<{ plans: WorkspacePlan[] }>('/api/workspaces');
  const [step, setStep] = useState(0), [name, setName] = useState(''), [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false), [origin, setOrigin] = useState('');
  const availability = useWorkspaceSlugAvailability(slug);
  useEffect(() => setOrigin(window.location.origin), []);
  const [accent, setAccent] = useState('#EB6739'), [logo, setLogo] = useState<string | null>(null);
  const [plan, setPlan] = useState<PlanKey>('starter'), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(()=>{const choice=new URLSearchParams(window.location.search).get('plan');if(validPlan(choice))setPlan(choice);},[]);
  async function submit(event: FormEvent) {
    event.preventDefault(); setError('');
    if (step === 1) { setStep(2); return; }
    setBusy(true);
    try {
      const check = await availability.verify();
      if (!check.available) { setStep(0); setError(t(check.reason === 'reserved' ? 'workspace.slug.reserved' : check.reason === 'invalid' ? 'workspace.slug.invalid' : 'workspace.slug.taken')); setBusy(false); return; }
      if (step === 0) { setStep(1); setBusy(false); return; }
      const url = await createWorkspaceAndOpenCheckout(
        () => apiSend<{workspace: WorkspaceSummary}>('/api/workspaces','POST',{name,slug,accent,logo,plan}),
        workspace => apiSend<WorkspaceBillingResult>(`/api/workspaces/${workspace.slug}/billing`,'POST',{action:'checkout',plan:workspace.plan_key,interval:'month'}),
      );
      window.location.assign(url);
    }
    catch (e) {
      if (e instanceof ApiError && e.status === 409) { setStep(0); void availability.verify().catch(() => {}); }
      setError(e instanceof Error ? e.message : translate(lang, 'app.teams.create.page.unable.to.create')); setBusy(false);
    }
  }
  return <main className={`min-h-screen bg-page px-4 font-body text-ink ${step === 2 ? "py-4 md:py-5" : "py-8"}`}><div className={`mx-auto ${step === 2 ? "max-w-6xl" : "max-w-5xl"}`}><a href="/" aria-label={translate(lang, "app.teams.create.page.back.to.community")}><AxlyLogo /></a><div className={step === 2 ? "mt-5 grid items-start gap-5" : "mt-12 grid items-start gap-10 lg:grid-cols-[.8fr_1.2fr]"}><div className={step === 2 ? "hidden" : undefined}><span className="text-xs font-bold uppercase tracking-widest text-brand">Axly Teams</span><h1 className={`mt-3 font-display font-bold tracking-tight ${step === 2 ? "text-2xl" : "text-4xl"}`}>{translate(lang, "app.teams.create.page.a.new.space")}{step === 2 ? " " : <br />}{translate(lang, "app.teams.create.page.the.same.spark")}</h1><p className={step === 2 ? "hidden" : "mt-5 text-sm leading-7 text-subtle"}>{translate(lang, "app.teams.create.page.your.professional.library.colleagues.and.ideas.in.a")}</p><div className={`${step === 2 ? "mt-2" : "mt-6"} flex items-center gap-2 text-xs text-subtle`}><LockKeyhole size={16} />{translate(lang, "app.teams.create.page.no.professional.content.is.published.automatically")}</div>{step !== 2 && <AxlyMascot size={150} variant="wave" className="mt-8" />}</div>
      <Card className={step === 2 ? "p-4 md:p-5" : "p-6 md:p-8"}><div className={`${step === 2 ? "mb-4" : "mb-7"} flex gap-2`}>{[t('workspace.create.step.company'), t('workspace.create.step.identity'), t('workspace.create.step.plan')].map((label, index) => <div key={label} className="flex-1"><div className={`mb-2 h-1 rounded-full ${index <= step ? 'bg-brand' : 'bg-raised'}`} /><span className="text-[10px] text-subtle">{index + 1}. {label}</span></div>)}</div><form onSubmit={submit} className="space-y-5"><fieldset disabled={busy} className="space-y-5">
        {step === 0 && <WorkspaceAddressField name={name} slug={slug} availability={availability}
          onName={value => { setName(value); if (!slugEdited) setSlug(workspaceSlugFromName(value)); setError(''); }}
          onSlug={value => { setSlugEdited(true); setSlug(value); setError(''); }}
          onGenerate={() => { setSlugEdited(false); setSlug(workspaceSlugFromName(name)); setError(''); }} />}

        {step === 1 && <><Sparkles size={26} className="text-brand" /><h2 className="font-display text-xl font-semibold">{translate(lang, "app.teams.create.page.make.it.your.space")}</h2><label className="block text-sm">{translate(lang, "app.teams.create.page.logo.png.jpeg.or.webp.200.kb")}<input className="mt-3 block w-full text-xs" type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { const file = e.target.files?.[0]; if (!file) return; if (file.size > 200000) { setError(translate(lang, "app.teams.create.page.the.logo.must.be.smaller.than.200.kb")); return; } const reader = new FileReader(); reader.onload = () => { setLogo(String(reader.result)); setError(''); }; reader.readAsDataURL(file); }} /></label>{logo && <img src={logo} alt={t('workspace.create.logo.alt')} className="h-16 w-16 rounded-xl object-contain" />}<label className="flex items-center justify-between text-sm">{translate(lang, "components.axly.WorkspaceAdminView.workspace.color")}<input aria-label={translate(lang, "app.teams.create.page.workspace.color")} type="color" value={accent} onChange={e => setAccent(e.target.value)} className="h-10 w-16 cursor-pointer" /></label><WorkspaceColorPreview accent={accent} /><p className="text-xs leading-6 text-subtle">{translate(lang, "app.teams.create.page.a.light.identity.keeping.the.axly.mascot.and")}</p></>}
        {step === 2 && <><h2 className="font-display text-xl font-semibold">{translate(lang, "app.teams.create.page.choose.your.next.step")}</h2><div className="grid auto-cols-[88%] grid-flow-col gap-4 overflow-x-auto p-1 pb-3 snap-x snap-mandatory sm:auto-cols-auto sm:grid-flow-row sm:grid-cols-2 sm:overflow-visible" role="radiogroup" aria-label={t('workspace.plans.compare')}>{api.data?.plans.map(offer => <label key={offer.key} className={`block min-w-0 snap-start cursor-pointer rounded-2xl border p-4 transition-colors focus-within:ring-2 focus-within:ring-brand ${plan === offer.key ? 'border-brand bg-brand/5' : 'border-line hover:border-brand/50'}`}><div className="flex items-start gap-3"><input className="mt-1 shrink-0 accent-[#EB6739]" type="radio" name="plan" value={offer.key} checked={plan === offer.key} aria-label={offer.name} onChange={() => setPlan(offer.key)} /><div className="min-w-0 flex-1"><strong className="font-display text-lg">{offer.name}</strong><p className="mt-1 text-xs leading-5 text-subtle">{t(offer.key === 'starter' ? 'workspace.plans.starter.for' : 'workspace.plans.team.for')}</p></div><span className="shrink-0 text-right"><strong className="text-sm"><PaddlePrice priceId={offer.monthly_price_id} fallback={new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : 'en-US', { style: 'currency', currency: offer.currency }).format(offer.monthly_amount / 100)} /></strong><span className="block text-[10px] text-subtle">{translate(lang, "app.teams.create.page.month.workspace")}</span></span></div><WorkspacePlanFeatures plan={offer.key} className="mt-4 border-t border-line pt-4" />{offer.seat_limit != null && <p className="mt-3 text-xs font-medium text-ink">{t('workspace.plans.members.included', { count: offer.seat_limit })}</p>}{offer.trial_days != null && <p className="mt-2 text-xs text-subtle">{t('workspace.plans.trial.days', { count: offer.trial_days })}</p>}</label>)}</div><p className="rounded-xl bg-raised p-3 text-xs leading-6 text-subtle">{translate(lang, "app.teams.create.page.secure.billing.will.be.available.after.provider.configuration")}</p></>}
        {slug && <div className="rounded-xl border border-line bg-raised p-3"><p className="mb-1 text-xs text-subtle">{t('workspace.slug.preview')}</p><code className="block break-all text-xs font-semibold text-ink" data-workspace-url>{origin}/w/{slug}</code></div>}
        {error && <p role="alert" className="text-sm text-bad">{error}</p>}{api.error && <p role="alert" className="text-sm text-bad">{translate(lang, "app.teams.create.page.sign.in.to.create.your.workspace")}</p>}<div className="flex justify-between gap-3 border-t border-line pt-5">{step > 0 ? <Button type="button" variant="ghost" onClick={() => setStep(step - 1)}><ArrowLeft size={15} />{translate(lang, "common.back")}</Button> : <a href="/" className="self-center text-xs text-subtle">{translate(lang, "app.teams.create.page.community.stays.free")}</a>}<Button disabled={busy || api.loading || !!api.error || step === 0 && !availability.available} type="submit">{busy ? translate(lang, "app.teams.create.page.creating") : step === 2 ? translate(lang, "app.teams.create.page.create.workspace") : translate(lang, "common.continue")}{step === 2 ? <Check size={16} /> : <ArrowRight size={16} />}</Button></div>
      </fieldset></form></Card></div></div></main>;
}
