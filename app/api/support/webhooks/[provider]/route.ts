import { translate } from '@/lib/translations';
import { applySupportPayment, supportFailure, readSupportBody } from '@/lib/support';
import { supportAdapter, SupportError } from '@/lib/support-payment';
export async function POST(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  try {
    const { provider } = await params, adapter = supportAdapter(provider);
    const raw = await readSupportBody(req, 1000000);
    if (!await adapter.verify(raw, req)) throw new SupportError(translate('fr', 'api.signatureInvalid'), 400, "api.signatureInvalid");
    const event = JSON.parse(raw.toString('utf8'));
    event.type ??= event.event_type;
    if (provider === 'paypal') event.created = Math.floor(Date.parse(event.create_time) / 1000);
    if (typeof event.id !== 'string' || event.id.length > 200 || typeof event.type !== 'string' || !Number.isSafeInteger(event.created)) throw new SupportError(translate('fr', 'api.eventInvalid'), 400, "api.eventInvalid");
    const payment = await adapter.resolve(event);
    if (payment) await applySupportPayment(provider, event, payment);
    return Response.json({ received: true });
  } catch (error) { return supportFailure(error, req); }
}
