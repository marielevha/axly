import { createHmac, timingSafeEqual } from 'node:crypto';
export { openBilling, consumeStripeEvent } from '@/lib/workspace-billing-service';

export function verifyStripeSignature(body: Buffer, header: string | null, secret: string, now = Date.now()): boolean {
  if (!header || !secret) return false;
  const fields = header.split(',').map(part => part.trim().split('='));
  const timestamp = fields.find(([key]) => key === 't')?.[1];
  if (!timestamp || !/^\d+$/.test(timestamp) || Math.abs(now / 1000 - Number(timestamp)) > 300) return false;
  const expected = createHmac('sha256', secret).update(timestamp + '.').update(body).digest();
  return fields.filter(([key]) => key === 'v1').some(([, signature]) => {
    if (!/^[0-9a-f]{64}$/i.test(signature ?? '')) return false;
    return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
  });
}
