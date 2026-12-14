/** Public publisher details only. Never pass the complete environment to a page. */
export function legalConfiguration() {
  const text = (key: string) => (process.env[key] ?? '').trim().slice(0,1000);
  const email = text('LEGAL_CONTACT_EMAIL');
  const days = Number(process.env.LEGAL_REFUND_GUARANTEE_DAYS ?? 14);
  return {
    operator: text('LEGAL_OPERATOR_NAME') || 'Axly', address:text('LEGAL_OPERATOR_ADDRESS'),
    registration:text('LEGAL_REGISTRATION_ID'), hosting:text('LEGAL_HOSTING_PROVIDER'),
    contact: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '',
    guaranteeDays: Number.isInteger(days) && days >= 0 && days <= 90 ? days : 0,
    updated:'2026-12-14',
  };
}
export type LegalConfiguration = ReturnType<typeof legalConfiguration>;
