'use client';
import { useEffect, useState } from 'react';
import { initializePaddle } from '@paddle/paddle-js';
import { useI18n } from '@/lib/i18n';
import { translate } from '@/lib/translations';
export function PaddlePrice({priceId,fallback,fallbackOnError=false}:{priceId:string|null;fallback:React.ReactNode;fallbackOnError?:boolean}) {
  const {lang} = useI18n(); const [total,setTotal] = useState<string>(),[paddleEnabled,setPaddleEnabled] = useState(false),[failed,setFailed] = useState(false),[trial,setTrial] = useState<number>();
  useEffect(()=>{let disposed=false; setTotal(undefined);
    setPaddleEnabled(false); setFailed(false); setTrial(undefined);
    // Creem product IDs and Stripe price IDs use the server catalog, never Paddle's SDK.
    if (!priceId?.startsWith('pri_')) return;
    void (async()=>{const response=await fetch('/api/billing/paddle/config'); if(response.status===404)return; setPaddleEnabled(true); if(!response.ok||!priceId){if(!disposed)setFailed(true);return;}
      const config=await response.json(); const paddle=await initializePaddle({environment:config.environment,token:config.token});
      if(!paddle)throw new Error('Paddle unavailable');
      const preview=await paddle?.PricePreview({items:[{priceId,quantity:1}]});
      if(!disposed){const item=preview?.data.details.lineItems[0];setTotal(item?.formattedTotals.total); if(item?.price.trialPeriod?.interval==='day')setTrial(item.price.trialPeriod.frequency);}
    })().catch(()=>{if(!disposed)setFailed(true);});return()=>{disposed=true;};
  },[priceId]);
  // Public pricing keeps its authoritative catalog price visible while localization loads.
  return <>{paddleEnabled ? total ?? (fallbackOnError ? fallback : translate(lang,failed ? 'billing.paddle.priceUnavailable' : 'billing.paddle.pricePending')) : fallback}{paddleEnabled && trial && <span className="mt-1 block text-xs font-normal text-subtle">{translate(lang,'billing.paddle.trial',{days:trial})}</span>}</>;
}
