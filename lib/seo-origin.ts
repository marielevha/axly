export function seoOrigin(): string {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_APP_URL || 'https://axly-prompt.com');
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error();
    return url.origin;
  } catch { return 'https://axly-prompt.com'; }
}
