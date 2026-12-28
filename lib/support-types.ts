export type SupportStatus = 'pending' | 'confirmed' | 'failed' | 'canceled' | 'partially_refunded' | 'refunded' | 'disputed';
export interface SupportSettings {
  provider: 'stripe' | 'paypal'; enabled: boolean; suggestedAmounts: number[]; allowedCurrencies: string[];
  customAmountMin: number; customAmountMax: number; publicMessageEnabled: boolean; successMessage: string;
}
export interface SupportPublicData { settings: SupportSettings; checkoutAvailable: boolean; messages: { id: string; message: string; name: string | null }[] }
export interface SupportContribution {
  id: string; amount: number; currency: string; payment_status: SupportStatus; refunded_amount: number;
  is_anonymous: number; supporter_message: string; message_publication_consent: number; message_published: number;
  created_at: string; confirmed_at: string | null; supporter_name: string | null; payment_provider: string;
  provider_transaction_id: string | null;
}
export interface SupportAdminData {
  settings: SupportSettings; checkoutAvailable: boolean; configurationIssues: string[];
  contributions: SupportContribution[]; totalRows: number; pageSize: number; page: number;
  totals: { currency: string; gross: number; refunded: number; count: number; anonymous: number }[];
  monthly: { month: string; currency: string; gross: number; refunded: number; count: number }[];
}
export const SUPPORT_STATUSES: SupportStatus[] = ['pending', 'confirmed', 'failed', 'canceled', 'partially_refunded', 'refunded', 'disputed'];
// Only two-decimal currencies are enabled by this implementation.
export const SUPPORT_CURRENCIES = ['EUR', 'USD', 'GBP', 'CAD', 'CHF', 'MAD'] as const;
export function supportMoney(amount: number, currency: string): string {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency }).format(amount / 100);
}
export function parseSupportAmount(value: string): number | null {
  const normalized = value.trim().replace(',', '.');
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, fraction = ''] = normalized.split('.');
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(amount) ? amount : null;
}
