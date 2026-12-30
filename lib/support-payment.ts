import { translate } from '@/lib/translations';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { SupportStatus } from '@/lib/support-types';
import { paypalSupportAdapter } from '@/lib/support-paypal';
export class SupportError extends Error { constructor(message: string, readonly status = 400, readonly messageKey?: import('@/lib/translations').MessageKey) { super(message); } }
export interface CheckoutInput { id: string; amount: number; currency: string; receiptToken: string; existingSessionId?: string }
export interface VerifiedPayment {
  contributionId: string; transactionId: string | null; sessionId: string | null; amount: number; currency: string;
  status: SupportStatus; refunded: number; receiptUrl: string | null; paid: boolean;
  refund?: { id: string; amount: number };
}
export interface SupportPaymentAdapter {
  name: string;
  configurationIssues(): string[];
  checkout(input: CheckoutInput): Promise<{ id: string; url: string }>;
  verify(raw: Buffer, req: Request): boolean | Promise<boolean>;
  capture?(id: string, contributionId: string): Promise<void>;
  resolve(event: Record<string, any>): Promise<VerifiedPayment | null>;
}
export function verifySupportSignature(raw: Buffer, header: string | null, secret: string, now = Date.now()): boolean {
  if (!header || !secret) return false;
  const entries = header.split(',').map(item => item.split('='));
  const timestamp = entries.find(([key]) => key === 't')?.[1];
  if (!timestamp || !/^\d+$/.test(timestamp) || Math.abs(now / 1000 - Number(timestamp)) > 300) return false;
  const expected = createHmac('sha256', secret).update(timestamp + '.').update(raw).digest();
  return entries.some(([key, signature]) => key === 'v1' && /^[a-f0-9]{64}$/i.test(signature ?? '') && timingSafeEqual(expected, Buffer.from(signature, 'hex')));
}
async function stripe(path: string, body?: URLSearchParams, key?: string): Promise<Record<string, any>> {
  const secret = process.env.SUPPORT_STRIPE_SECRET_KEY;
  if (!secret) throw new SupportError(translate('fr', 'server.messages.payment.is.temporarily.unavailable'), 503, "server.messages.payment.is.temporarily.unavailable");
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${secret}`, 'Stripe-Version': '2026-10-28.endive', ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}), ...(key ? { 'Idempotency-Key': key } : {}) },
    body, signal: AbortSignal.timeout(15000), cache: 'no-store',
  });
  if (!response.ok) throw new SupportError(translate('fr', 'server.messages.the.provider.cannot.process.this.payment.please.retry.shortly'), 502, "server.messages.the.provider.cannot.process.this.payment.please.retry.shortly");
  return response.json();
}
const stripeAdapter: SupportPaymentAdapter = {
  name: 'stripe',
  configurationIssues() {
    const issues: string[] = [];
    if (!process.env.SUPPORT_STRIPE_SECRET_KEY || !process.env.SUPPORT_STRIPE_WEBHOOK_SECRET) issues.push('Clés Stripe spécifiques au soutien manquantes.');
    if (process.env.SUPPORT_MERCHANT_COUNTRY === 'MA') issues.push('Stripe ne permet pas l’ouverture directe d’un compte bénéficiaire au Maroc. Choisir un prestataire validé pour ce pays.');
    if (!/^[A-Z]{2}$/.test(process.env.SUPPORT_MERCHANT_COUNTRY ?? '') || process.env.SUPPORT_STRIPE_ELIGIBILITY_CONFIRMED !== 'true') issues.push('Pays du bénéficiaire et éligibilité des contributions volontaires à vérifier auprès de Stripe.');
    try { const url = new URL(process.env.NEXT_PUBLIC_APP_URL ?? ''); if (url.protocol !== 'https:' && !(process.env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1'].includes(url.hostname))) throw new Error(); }
    catch { issues.push('Adresse publique HTTPS de l’application à configurer.'); }
    return issues;
  },
  async checkout(input) {
    if (this.configurationIssues().length) throw new SupportError(translate('fr', 'server.messages.support.payments.are.not.ready.yet.you.will.not.be.charged'), 503, "server.messages.support.payments.are.not.ready.yet.you.will.not.be.charged");
    const destination = new URL('/support/thanks', process.env.NEXT_PUBLIC_APP_URL!);
    destination.searchParams.set('ref', input.receiptToken);
    const cancel = new URL(destination); cancel.searchParams.set('canceled', '1');
    if (input.existingSessionId) {
      const existing = await stripe(`checkout/sessions/${encodeURIComponent(input.existingSessionId)}`);
      if (existing.status !== 'open') return { id: input.existingSessionId, url: destination.toString() };
      if (typeof existing.url !== 'string' || !existing.url.startsWith('https://checkout.stripe.com/')) throw new SupportError(translate('fr', 'server.messages.invalid.session'), 502, "server.messages.invalid.session");
      return { id: input.existingSessionId, url: existing.url };
    }
    const values = new URLSearchParams({ mode: 'payment', 'line_items[0][price_data][currency]': input.currency.toLowerCase(), 'line_items[0][price_data][unit_amount]': String(input.amount), 'line_items[0][price_data][product_data][name]': 'Un café pour Axly — soutien ponctuel', 'line_items[0][quantity]': '1', 'metadata[axly_support_id]': input.id, 'payment_intent_data[metadata][axly_support_id]': input.id, client_reference_id: input.id, success_url: destination.toString(), cancel_url: cancel.toString() });
    // Stable parameters and idempotency key: retrying cannot create another payment.
    const session = await stripe('checkout/sessions', values, `support-${input.id}`);
    if (typeof session.id !== 'string' || typeof session.url !== 'string' || !session.url.startsWith('https://checkout.stripe.com/')) throw new SupportError(translate('fr', 'server.messages.invalid.checkout.session'), 502, "server.messages.invalid.checkout.session");
    return { id: session.id, url: session.url };
  },
  verify(raw, req) { return verifySupportSignature(raw, req.headers.get('stripe-signature'), process.env.SUPPORT_STRIPE_WEBHOOK_SECRET ?? ''); },
  async resolve(event) {
    const type = String(event.type), object = event.data?.object;
    let session: Record<string, any> | undefined, intent: Record<string, any> | undefined;
    if (/^checkout\.session\.(completed|async_payment_succeeded|async_payment_failed|expired)$/.test(type)) {
      if (typeof object?.id !== 'string' || !object.id.startsWith('cs_')) throw new SupportError(translate('fr', 'server.messages.invalid.session'), 400, "server.messages.invalid.session");
      session = await stripe(`checkout/sessions/${encodeURIComponent(object.id)}?expand[]=payment_intent.latest_charge`);
      if (session.mode !== 'payment') return null;
      intent = typeof session.payment_intent === 'object' ? session.payment_intent : session.payment_intent ? await stripe(`payment_intents/${encodeURIComponent(session.payment_intent)}?expand[]=latest_charge`) : undefined;
    } else if (/^payment_intent\.(succeeded|payment_failed|canceled)$/.test(type)) {
      if (typeof object?.id !== 'string' || !object.id.startsWith('pi_')) throw new SupportError(translate('fr', 'server.messages.invalid.transaction'), 400, "server.messages.invalid.transaction");
      intent = await stripe(`payment_intents/${encodeURIComponent(object.id)}?expand[]=latest_charge`);
    } else if (type === 'charge.refunded' || /^charge\.dispute\.(created|closed)$/.test(type) || /^refund\.(created|updated|failed)$/.test(type)) {
      let chargeId = object?.object === 'charge' ? object.id : object?.charge;
      if (typeof chargeId !== 'string' || !chargeId.startsWith('ch_')) return null;
      const charge = await stripe(`charges/${encodeURIComponent(chargeId)}`);
      if (typeof charge.payment_intent !== 'string') return null;
      intent = await stripe(`payment_intents/${encodeURIComponent(charge.payment_intent)}?expand[]=latest_charge`);
    } else return null;
    const id = intent?.metadata?.axly_support_id ?? session?.metadata?.axly_support_id;
    if (typeof id !== 'string') return null; // Unrelated payments never enter this ledger.
    const charge = intent?.latest_charge && typeof intent.latest_charge === 'object' ? intent.latest_charge : null;
    const paid = intent?.status === 'succeeded' && Number(intent.amount_received) === Number(intent.amount) && charge?.paid === true && charge?.captured === true;
    const amount = Number(intent?.amount ?? session?.amount_total), refunded = Number(charge?.amount_refunded ?? 0);
    let status: SupportStatus = paid ? charge?.disputed ? 'disputed' : refunded >= amount ? 'refunded' : refunded > 0 ? 'partially_refunded' : 'confirmed' : intent?.status === 'canceled' || session?.status === 'expired' ? 'canceled' : type.endsWith('payment_failed') || type.endsWith('async_payment_failed') ? 'failed' : 'pending';
    return { contributionId: id, transactionId: intent?.id ?? null, sessionId: session?.id ?? null, amount, currency: String(intent?.currency ?? session?.currency).toUpperCase(), status, refunded, paid, receiptUrl: typeof charge?.receipt_url === 'string' && charge.receipt_url.startsWith('https://pay.stripe.com/') ? charge.receipt_url : null };
  },
};
export function supportAdapter(provider: string): SupportPaymentAdapter {
  if (provider === 'paypal') return paypalSupportAdapter;
  if (provider !== 'stripe') throw new SupportError(translate('fr', 'server.messages.support.payment.provider.is.not.configured'), 503, "server.messages.support.payment.provider.is.not.configured");
  return stripeAdapter;
}
