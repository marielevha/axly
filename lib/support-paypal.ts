import { translate } from '@/lib/translations';
import { SupportError, type SupportPaymentAdapter } from '@/lib/support-payment';
import { parseSupportAmount } from '@/lib/support-types';
function baseUrl() { return process.env.SUPPORT_PAYPAL_MODE === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com'; }
async function paypal(path: string, body?: Record<string, unknown>, idempotency?: string): Promise<Record<string, any>> {
  const client = process.env.SUPPORT_PAYPAL_CLIENT_ID, secret = process.env.SUPPORT_PAYPAL_CLIENT_SECRET;
  if (!client || !secret) throw new SupportError(translate('fr', 'server.messages.paypal.payments.are.not.configured.yet'), 503, "server.messages.paypal.payments.are.not.configured.yet");
  const auth = await fetch(`${baseUrl()}/v1/oauth2/token`, { method: 'POST', headers: { Authorization: `Basic ${Buffer.from(`${client}:${secret}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials', signal: AbortSignal.timeout(15000), cache: 'no-store' });
  if (!auth.ok) throw new SupportError(translate('fr', 'server.messages.unable.to.connect.to.the.payment.provider'), 502, "server.messages.unable.to.connect.to.the.payment.provider");
  const token = (await auth.json()).access_token;
  const response = await fetch(`${baseUrl()}${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'return=representation', ...(idempotency ? { 'PayPal-Request-Id': idempotency } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000), cache: 'no-store' });
  if (!response.ok) throw new SupportError(translate('fr', 'server.messages.the.payment.provider.cannot.process.this.request'), 502, "server.messages.the.payment.provider.cannot.process.this.request");
  return response.json();
}
export const paypalSupportAdapter: SupportPaymentAdapter = {
  name: 'paypal',
  configurationIssues() {
    const issues: string[] = [];
    if (!process.env.SUPPORT_PAYPAL_CLIENT_ID || !process.env.SUPPORT_PAYPAL_CLIENT_SECRET || !process.env.SUPPORT_PAYPAL_WEBHOOK_ID) issues.push('Compte PayPal marchand/API, identifiants et webhook à configurer. Un compte personnel seul ne garantit pas l’accès à Checkout.');
    if (process.env.SUPPORT_PAYPAL_ELIGIBILITY_CONFIRMED !== 'true' || !/^[A-Z]{2}$/.test(process.env.SUPPORT_MERCHANT_COUNTRY ?? '')) issues.push('Faire confirmer par PayPal l’encaissement du soutien volontaire, le statut du bénéficiaire et le retrait au Maroc avant activation.');
    if (!['sandbox', 'live'].includes(process.env.SUPPORT_PAYPAL_MODE ?? '')) issues.push('Choisir explicitement le mode PayPal sandbox ou live.');
    try { const url = new URL(process.env.NEXT_PUBLIC_APP_URL ?? ''); if (url.protocol !== 'https:' && !(process.env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1'].includes(url.hostname))) throw new Error(); }
    catch { issues.push('Adresse publique HTTPS de l’application à configurer.'); }
    return issues;
  },
  async checkout(input) {
    if (this.configurationIssues().length) throw new SupportError(translate('fr', 'server.messages.support.payments.are.not.ready.yet'), 503, "server.messages.support.payments.are.not.ready.yet");
    if (!['EUR', 'USD', 'GBP', 'CAD', 'CHF'].includes(input.currency)) throw new SupportError(translate('fr', 'server.messages.this.currency.is.not.available.for.this.payment.adapter'), 400, "server.messages.this.currency.is.not.available.for.this.payment.adapter");
    const success = new URL('/support/thanks', process.env.NEXT_PUBLIC_APP_URL!); success.searchParams.set('ref', input.receiptToken); success.searchParams.set('provider', 'paypal');
    const cancel = new URL(success); cancel.searchParams.set('canceled', '1');
    if (input.existingSessionId) {
      const existing = await paypal(`/v2/checkout/orders/${encodeURIComponent(input.existingSessionId)}`);
      if (existing.purchase_units?.[0]?.custom_id !== input.id) throw new SupportError(translate('fr', 'server.messages.inconsistent.session'), 409, "server.messages.inconsistent.session");
      const url = existing.links?.find((link: Record<string, string>) => ['approve', 'payer-action'].includes(link.rel))?.href;
      if (typeof url === 'string' && /^https:\/\/(www\.)?(sandbox\.)?paypal\.com\//.test(url)) return { id: input.existingSessionId, url };
      return { id: input.existingSessionId, url: success.toString() };
    }
    const order = await paypal('/v2/checkout/orders', { intent: 'CAPTURE', purchase_units: [{ reference_id: input.id, custom_id: input.id, description: translate('en', 'support.paymentDescription'), amount: { currency_code: input.currency, value: (input.amount / 100).toFixed(2) } }], payment_source: { paypal: { experience_context: { brand_name: 'Axly', shipping_preference: 'NO_SHIPPING', user_action: 'PAY_NOW', return_url: success.toString(), cancel_url: cancel.toString() } } } }, input.id);
    const link = order.links?.find((value: Record<string, string>) => ['payer-action', 'approve'].includes(value.rel))?.href;
    if (typeof order.id !== 'string' || typeof link !== 'string' || !/^https:\/\/(www\.)?(sandbox\.)?paypal\.com\//.test(link)) throw new SupportError(translate('fr', 'server.messages.invalid.paypal.session'), 502, "server.messages.invalid.paypal.session");
    return { id: order.id, url: link };
  },
  async capture(id, contributionId) {
    const order = await paypal(`/v2/checkout/orders/${encodeURIComponent(id)}`);
    if (order.intent !== 'CAPTURE' || order.purchase_units?.length !== 1 || order.purchase_units[0].custom_id !== contributionId) throw new SupportError(translate('fr', 'server.messages.inconsistent.payment'), 409, "server.messages.inconsistent.payment");
    if (order.status === 'COMPLETED') return;
    if (order.status !== 'APPROVED') throw new SupportError(translate('fr', 'server.messages.the.payment.must.be.approved.in.paypal'), 409, "server.messages.the.payment.must.be.approved.in.paypal");
    await paypal(`/v2/checkout/orders/${encodeURIComponent(id)}/capture`, {}, `cap-${contributionId.replaceAll('-', '')}`);
    // Only a subsequently verified webhook writes to the confirmed ledger.
  },
  async verify(raw, req) {
    if (!process.env.SUPPORT_PAYPAL_WEBHOOK_ID) return false;
    const transmissionTime = req.headers.get('paypal-transmission-time');
    if (!transmissionTime || Number.isNaN(Date.parse(transmissionTime)) || Math.abs(Date.now() - Date.parse(transmissionTime)) > 300000) return false;
    const fields = ['paypal-auth-algo', 'paypal-cert-url', 'paypal-transmission-id', 'paypal-transmission-sig'];
    if (fields.some(field => !req.headers.get(field))) return false;
    const result = await paypal('/v1/notifications/verify-webhook-signature', { auth_algo: req.headers.get(fields[0]), cert_url: req.headers.get(fields[1]), transmission_id: req.headers.get(fields[2]), transmission_sig: req.headers.get(fields[3]), transmission_time: transmissionTime, webhook_id: process.env.SUPPORT_PAYPAL_WEBHOOK_ID, webhook_event: JSON.parse(raw.toString('utf8')) });
    return result.verification_status === 'SUCCESS';
  },
  async resolve(event) {
    const type = String(event.event_type), resource = event.resource;
    if (!/^PAYMENT\.CAPTURE\.(COMPLETED|DENIED|PENDING|REFUNDED|REVERSED)$/.test(type)) return null;
    let captureId = resource?.id;
    let refund: { id: string; amount: number } | undefined;
    let refundCurrency: string | undefined;
    if (type === 'PAYMENT.CAPTURE.REFUNDED') {
      if (typeof resource?.id !== 'string') throw new SupportError(translate('fr', 'server.messages.invalid.refund'), 400, "server.messages.invalid.refund");
      const confirmed = await paypal(`/v2/payments/refunds/${encodeURIComponent(resource.id)}`);
      if (confirmed.status !== 'COMPLETED') return null;
      const up = confirmed.links?.find((value: Record<string, string>) => value.rel === 'up')?.href;
      captureId = typeof up === 'string' ? up.match(/\/v2\/payments\/captures\/([a-z0-9]+)$/i)?.[1] : undefined;
      const amount = parseSupportAmount(String(confirmed.amount?.value));
      if (!amount) throw new SupportError(translate('fr', 'server.messages.invalid.refund.amount'), 400, "server.messages.invalid.refund.amount");
      refund = { id: confirmed.id, amount };
      refundCurrency = confirmed.amount?.currency_code;
    }
    if (typeof captureId !== 'string' || !/^[a-z0-9]+$/i.test(captureId)) throw new SupportError(translate('fr', 'server.messages.invalid.capture'), 400, "server.messages.invalid.capture");
    const capture = await paypal(`/v2/payments/captures/${encodeURIComponent(captureId)}`);
    if (refund && refundCurrency !== capture.amount?.currency_code) throw new SupportError(translate('fr', 'server.messages.inconsistent.refund.currency'), 409, "server.messages.inconsistent.refund.currency");
    if (typeof capture.custom_id !== 'string') return null;
    const amount = parseSupportAmount(String(capture.amount?.value));
    if (!amount) throw new SupportError(translate('fr', 'server.messages.invalid.payment.amount'), 400, "server.messages.invalid.payment.amount");
    const paid = ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(capture.status);
    return { contributionId: capture.custom_id, transactionId: capture.id, sessionId: capture.supplementary_data?.related_ids?.order_id ?? null, amount, currency: String(capture.amount.currency_code), paid, status: type === 'PAYMENT.CAPTURE.REVERSED' ? 'disputed' : paid ? 'confirmed' : capture.status === 'DECLINED' || capture.status === 'DENIED' ? 'failed' : 'pending', refunded: capture.status === 'REFUNDED' ? amount : 0, receiptUrl: null, refund };
  },
};
