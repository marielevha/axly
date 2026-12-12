"use client";
import { useI18n } from "@/lib/i18n";

import { translate } from "@/lib/translations";

import { useEffect, useState } from 'react';
import { ArrowRight, Loader2, RefreshCw } from 'lucide-react';
import { AxlyLogo } from '@/components/axly/AxlyMascot';
import { SupportMascot } from '@/components/axly/SupportMascot';
import { Button, Card } from '@/components/axly/ui';
import { supportMoney } from '@/lib/support-types';
interface Receipt { paymentStatus: string; amount: number; currency: string; refundedAmount: number; receiptUrl: string | null; confirmedAt: string | null; successMessage: string }
export function SupportThanks() {
  const { lang } = useI18n();

  const [receipt, setReceipt] = useState<Receipt | null>(null), [error, setError] = useState(''), [canceled, setCanceled] = useState(false), [version, setVersion] = useState(0);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search), token = params.get('ref'); setCanceled(params.get('canceled') === '1');
    if (!token) { setError(translate(lang, "components.axly.SupportThanks.no.contribution.reference")); return; }
    let live = true, timer: ReturnType<typeof setTimeout> | undefined, count = 0;
    const controller = new AbortController();
    async function load() {
      try { const response = await fetch('/api/support/receipt', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: controller.signal }); const data = await response.json(); if (!response.ok) throw new Error(data.error || translate(lang, "components.axly.SupportThanks.receipt.unavailable")); if (!live) return; setReceipt(data); if (data.confirmedAt) { setError(''); sessionStorage.removeItem('axly-support-attempt'); } if (['pending','failed'].includes(data.paymentStatus) && count++ < 12 && !params.get('canceled')) timer = setTimeout(load, 2500); }
      catch (e) { if (live && e instanceof Error && e.name !== 'AbortError') setError(e.message); }
    }
    async function begin() {
      if (params.get('provider') === 'paypal' && !params.get('canceled')) {
        try {
          const response = await fetch('/api/support/capture', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ receiptToken: token }), signal: controller.signal });
          if (!response.ok) { const result = await response.json(); if (live) setError(result.error || 'Confirmation PayPal indisponible.'); }
        } catch (error) { if (live && error instanceof Error && error.name !== 'AbortError') setError(error.message); }
      }
      if (live) await load();
    }
    void begin(); return () => { live = false; controller.abort(); if (timer) clearTimeout(timer); };
  }, [version]);
  const paid = receipt?.confirmedAt && ['confirmed','partially_refunded'].includes(receipt.paymentStatus);
  return <div className="min-h-screen bg-page px-5 py-7 text-ink"><header className="mx-auto max-w-6xl"><a href="/" aria-label={translate(lang, "AxlyApp.axly.home")}><AxlyLogo /></a></header><main className="mx-auto max-w-xl py-10 text-center"><SupportMascot celebrate={!!paid} /><Card className="mt-7 p-6 sm:p-9"><span className="text-xs font-bold uppercase tracking-[0.16em] text-brand">{translate(lang, "components.axly.SupportThanks.the.coffee.corner")}</span><h1 className="mt-4 font-display text-2xl font-bold md:text-3xl">{paid ? translate(lang, "components.axly.SupportThanks.yum.axly.just.received.its.coffee") : receipt?.paymentStatus === 'refunded' ? translate(lang, "components.axly.SupportThanks.the.coffee.was.refunded") : canceled || receipt?.paymentStatus === 'canceled' ? translate(lang, "components.axly.SupportThanks.another.time.perhaps") : receipt?.paymentStatus === 'failed' ? translate(lang, "components.axly.SupportThanks.the.payment.was.unsuccessful") : receipt?.paymentStatus === 'disputed' ? translate(lang, "components.axly.SupportThanks.the.payment.is.being.verified") : translate(lang, "components.axly.SupportThanks.waiting.for.coffee.confirmation")}</h1><p className="mt-5 text-sm leading-7 text-subtle">{paid ? receipt.successMessage : canceled ? translate(lang, "components.axly.SupportThanks.you.left.the.checkout.flow.if.a.payment") : receipt?.paymentStatus === 'refunded' ? translate(lang, "components.axly.SupportThanks.the.provider.has.confirmed.the.refund.the.time") : translate(lang, "components.axly.SupportThanks.only.secure.confirmation.from.the.provider.validates.a")}</p>{receipt && <p className="mt-5 font-display text-lg font-semibold">{supportMoney(receipt.amount, receipt.currency)}{receipt.refundedAmount > 0 && <span className="mt-1 block text-xs text-subtle">{translate(lang, "components.axly.ContributionsView.refunded")}{" "}{supportMoney(receipt.refundedAmount, receipt.currency)}</span>}</p>}{!receipt && !error && <Loader2 className="mx-auto mt-5 animate-spin text-brand" />}{error && <p role="alert" className="mt-4 text-sm text-bad">{error}</p>}{!paid && <Button variant="ghost" className="mt-4" onClick={() => setVersion(value => value + 1)}><RefreshCw size={14} />{translate(lang, "components.axly.SupportThanks.refresh.status")}</Button>}{paid && receipt.receiptUrl && <a href={receipt.receiptUrl} target="_blank" rel="noopener noreferrer" className="mt-5 block text-sm font-semibold text-brand">{translate(lang, "components.axly.SupportThanks.view.provider.receipt")}</a>}<a href="/explore" className="mt-7 flex items-center justify-center gap-2 rounded-full bg-brand px-5 py-3 text-sm font-semibold text-white">{translate(lang, "components.axly.SupportThanks.back.to.exploring.prompts")}<ArrowRight size={16} /></a><p className="mt-5 text-[11px] leading-5 text-subtle">{translate(lang, "components.axly.SupportThanks.one.time.support.no.subscription.no.community.privileges")}<br />{translate(lang, "components.axly.SupportThanks.no.tax.deductible.donation.receipt")}</p></Card></main></div>;
}
