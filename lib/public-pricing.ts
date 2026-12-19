import { plans } from '@/lib/workspaces';
import { paddleSelected, paddleConfiguration } from '@/lib/paddle-config';
import { paddleRequest } from '@/lib/paddle-billing';
import { AVAILABLE_WORKSPACE_PLANS } from '@/lib/workspace-plans';
import type { WorkspacePlan } from '@/lib/workspace-types';
import { logger } from '@/lib/logger';
import { creemSelected } from '@/lib/billing-provider';
import { creemConfiguration } from '@/lib/creem-config';
import { creemRequest, assertCreemMode } from '@/lib/creem-billing';

/** Public prices remain readable from the configured provider during a database outage. */
export async function publicPricingPlans(): Promise<WorkspacePlan[]|null> {
  try { return await plans(); } catch { logger.warn('public.pricing.catalog_unavailable'); }
  try {
    if (creemSelected()) {
      const c = creemConfiguration();
      return await Promise.all(AVAILABLE_WORKSPACE_PLANS.map(async plan=>{
        const id=c.products[plan.key];
        if(!/^prod_[A-Za-z0-9]+$/.test(id))throw new Error('Product unavailable');
        const product=await creemRequest(`products/${encodeURIComponent(id)}`);assertCreemMode(product);
        if(product.status!=='active'||product.billing_type!=='recurring'||product.billing_period!=='every-month'||!Number.isSafeInteger(product.price)||product.price<1||!(/^[A-Z]{3}$/).test(product.currency??''))throw new Error('Invalid monthly product');
        return {key:plan.key,name:plan.name,monthly_amount:product.price,currency:product.currency,monthly_price_id:id,yearly_price_id:null,seat_limit:null,trial_days:product.trial_period_days??null};
      }));
    }
    if (!paddleSelected()) return null;
    const configuration=paddleConfiguration();
    return await Promise.all(AVAILABLE_WORKSPACE_PLANS.map(async plan=>{
      const id=configuration.prices[plan.key];
      if(!/^pri_[a-z0-9]+$/.test(id))throw new Error('Price unavailable');
      const price=await paddleRequest(`prices/${encodeURIComponent(id)}`),amount=Number(price.unit_price?.amount),currency=price.unit_price?.currency_code;
      if(price.status!=='active'||price.billing_cycle?.interval!=='month'||price.billing_cycle?.frequency!==1||!Number.isSafeInteger(amount)||amount<1||!(/^[A-Z]{3}$/).test(currency??''))throw new Error('Invalid monthly price');
      return {key:plan.key,name:plan.name,monthly_amount:amount,currency,monthly_price_id:id,yearly_price_id:null,seat_limit:null,trial_days:null};
    }));
  } catch { logger.warn('public.pricing.provider_unavailable');return null; }
}
