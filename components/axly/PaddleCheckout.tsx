'use client';
import { useEffect, useState } from 'react';
import { initializePaddle } from '@paddle/paddle-js';
import { useI18n } from '@/lib/i18n';
import { translate } from '@/lib/translations';
export function PaddleCheckout() {
  const {lang} = useI18n();
  const [error,setError] = useState(false), [complete,setComplete] = useState(false);
  useEffect(() => {
    let disposed = false;
    async function open() {
      const id = new URLSearchParams(window.location.search).get('_ptxn');
      if (!/^txn_[a-z0-9]+$/.test(id ?? '')) throw new Error('Invalid transaction.');
      const response = await fetch('/api/billing/paddle/config');
      if (!response.ok) throw new Error('Paddle configuration unavailable.');
      const config = await response.json();
      if (!config.ready) throw new Error('Paddle is not ready.');
      const returnUrl = new URL('/api/billing/paddle/return',window.location.origin);
      returnUrl.searchParams.set('transaction_id',id!);
      let completed = false;
      const paddle = await initializePaddle({environment:config.environment,token:config.token,eventCallback:event => {
        if (event.name === 'checkout.completed') {completed=true;setComplete(true);}
        if (event.name === 'checkout.closed' && !completed && !disposed) {returnUrl.searchParams.set('outcome','canceled');window.location.assign(returnUrl.toString());}
      }});
      if (!paddle) throw new Error('Paddle failed to initialize.');
      const successUrl = new URL('/api/billing/paddle/return',window.location.origin);
      successUrl.searchParams.set('transaction_id',id!);
      if (!disposed) paddle.Checkout.open({transactionId:id!,settings:{displayMode:'overlay',variant:'one-page',locale:lang,allowLogout:false,successUrl:successUrl.toString()}});
    }
    void open().catch(() => {if (!disposed) setError(true);});
    return () => { disposed = true; };
  },[lang]);
  return <main className="mx-auto max-w-xl px-5 py-16 text-center"><h1 className="font-display text-3xl font-bold">{translate(lang,'billing.paddle.title')}</h1><p role="status" className="my-6">{translate(lang,error ? 'billing.paddle.error' : complete ? 'billing.paddle.pending' : 'billing.paddle.opening')}</p>{error && <button className="rounded-xl bg-brand px-5 py-3 text-white" onClick={()=>window.location.reload()}>{translate(lang,'billing.paddle.retry')}</button>}<a className="mt-6 block text-brand" href="/">{translate(lang,'billing.paddle.back')}</a></main>;
}
