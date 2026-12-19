/** Browser-safe validation. No API credentials or server modules belong here. */
export function creemCheckoutUrl(raw: string, mode: 'test' | 'live', theme: 'light' | 'dark', locale: 'fr' | 'en') {
  const url = new URL(raw);
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !['creem.io','www.creem.io'].includes(url.hostname)) throw new Error('Invalid Creem checkout origin');
  const prefix = mode === 'test' ? '/test/checkout/' : '/checkout/';
  if (!url.pathname.startsWith(prefix) || !/^(?:prod_[A-Za-z0-9]+\/)?(?:ch|chk)_[A-Za-z0-9]+\/?$/.test(url.pathname.slice(prefix.length))) throw new Error('Invalid Creem checkout session');
  const checkoutId = url.pathname.split('/').filter(Boolean).at(-1)!;
  url.searchParams.set('theme',theme); url.searchParams.set('locale',locale);
  return { url:url.toString(), checkoutId };
}
