"use client";
import { useEffect, useState } from 'react';
import { ArrowRight, Loader2, RefreshCw } from 'lucide-react';
import { AxlyLogo } from '@/components/axly/AxlyMascot';
import { SupportMascot } from '@/components/axly/SupportMascot';
import { Button, Card } from '@/components/axly/ui';
import { supportMoney } from '@/lib/support-types';
interface Receipt { paymentStatus: string; amount: number; currency: string; refundedAmount: number; receiptUrl: string | null; confirmedAt: string | null; successMessage: string }
export function SupportThanks() {
  const [receipt, setReceipt] = useState<Receipt | null>(null), [error, setError] = useState(''), [canceled, setCanceled] = useState(false), [version, setVersion] = useState(0);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search), token = params.get('ref'); setCanceled(params.get('canceled') === '1');
    if (!token) { setError('Aucune référence de contribution.'); return; }
    let live = true, timer: ReturnType<typeof setTimeout> | undefined, count = 0;
    const controller = new AbortController();
    async function load() {
      try { const response = await fetch('/api/support/receipt', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: controller.signal }); const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Reçu indisponible.'); if (!live) return; setReceipt(data); if (data.confirmedAt) { setError(''); sessionStorage.removeItem('axly-support-attempt'); } if (['pending','failed'].includes(data.paymentStatus) && count++ < 12 && !params.get('canceled')) timer = setTimeout(load, 2500); }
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
  return <div className="min-h-screen bg-page px-5 py-7 text-ink"><header className="mx-auto max-w-6xl"><a href="/" aria-label="Accueil Axly"><AxlyLogo /></a></header><main className="mx-auto max-w-xl py-10 text-center"><SupportMascot celebrate={!!paid} /><Card className="mt-7 p-6 sm:p-9"><span className="text-xs font-bold uppercase tracking-[0.16em] text-brand">Le coin café</span><h1 className="mt-4 font-display text-2xl font-bold md:text-3xl">{paid ? 'Miam ! Axly vient de recevoir son café ! ☕❤️' : receipt?.paymentStatus === 'refunded' ? 'Le café a été remboursé' : canceled || receipt?.paymentStatus === 'canceled' ? 'Une prochaine fois, peut-être ☕' : receipt?.paymentStatus === 'failed' ? 'Le paiement n’a pas abouti' : receipt?.paymentStatus === 'disputed' ? 'Le paiement est en cours de vérification' : 'On attend la confirmation du café…'}</h1><p className="mt-5 text-sm leading-7 text-subtle">{paid ? receipt.successMessage : canceled ? 'Tu as quitté le parcours de paiement. Si un paiement a été effectué, sa confirmation apparaîtra ici. Ton accès à Community reste le même.' : receipt?.paymentStatus === 'refunded' ? 'Le remboursement a été confirmé par le prestataire. Le délai de restitution dépend du moyen de paiement.' : 'Seule la confirmation sécurisée du prestataire valide une contribution. Cette page ne peut pas la confirmer à elle seule.'}</p>{receipt && <p className="mt-5 font-display text-lg font-semibold">{supportMoney(receipt.amount, receipt.currency)}{receipt.refundedAmount > 0 && <span className="mt-1 block text-xs text-subtle">Remboursé : {supportMoney(receipt.refundedAmount, receipt.currency)}</span>}</p>}{!receipt && !error && <Loader2 className="mx-auto mt-5 animate-spin text-brand" />}{error && <p role="alert" className="mt-4 text-sm text-bad">{error}</p>}{!paid && <Button variant="ghost" className="mt-4" onClick={() => setVersion(value => value + 1)}><RefreshCw size={14} />Actualiser le statut</Button>}{paid && receipt.receiptUrl && <a href={receipt.receiptUrl} target="_blank" rel="noopener noreferrer" className="mt-5 block text-sm font-semibold text-brand">Consulter le justificatif du prestataire</a>}<a href="/explore" className="mt-7 flex items-center justify-center gap-2 rounded-full bg-brand px-5 py-3 text-sm font-semibold text-white">Retourner explorer les prompts ✨<ArrowRight size={16} /></a><p className="mt-5 text-[11px] leading-5 text-subtle">Soutien ponctuel · aucun abonnement · aucun avantage communautaire.<br />Aucun reçu fiscal de don déductible.</p></Card></main></div>;
}
