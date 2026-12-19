/** Server-only provider selection. Never infer a payment environment from NODE_ENV. */
export function billingProvider(): 'stripe' | 'paddle' | 'creem' {
  const provider = process.env.BILLING_PROVIDER ?? 'stripe';
  if (provider !== 'stripe' && provider !== 'paddle' && provider !== 'creem') throw new Error('BILLING_PROVIDER must be stripe, paddle or creem.');
  return provider;
}
export const creemSelected = () => billingProvider() === 'creem';
