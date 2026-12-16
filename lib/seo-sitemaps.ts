import { getIdentityPool } from '@/lib/db';
import { databaseProvider } from '@/lib/database-config';
import { PUBLIC_STATIC_PATHS, localizedPublicPath } from '@/lib/public-routes';
import { seoOrigin } from '@/lib/seo-origin';
import { legalConfiguration } from '@/lib/legal-config';
import { dateToIso } from '@/lib/dates';

const CHUNK = 20000; // Two language URLs per record; stays below 50,000 URLs/file.
const table = (name: 'prompts' | 'categories') => `${databaseProvider === 'postgres' ? 'public.' : ''}${name}`;
const publicPrompts = "status='published' AND visibility='team' AND deleted_at IS NULL";
const xml = (value: string) => value.replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!);

export async function sitemapIndex(): Promise<string> {
  const pool = getIdentityPool();
  const [p, c] = await Promise.all([
    pool.query<{ n: string }>(`SELECT count(*) AS n FROM ${table('prompts')} WHERE ${publicPrompts}`),
    pool.query<{ n: string }>(`SELECT count(*) AS n FROM ${table('categories')} WHERE status='approved'`),
  ]);
  const files = ['pages.xml'];
  for (const [kind, count] of [['prompts', Number(p.rows[0]?.n ?? 0)], ['categories', Number(c.rows[0]?.n ?? 0)]] as const) {
    for (let i = 1; i <= Math.ceil(count / CHUNK); i++) files.push(`${kind}-${i}.xml`);
  }
  return '<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + files.map(file => `<sitemap><loc>${xml(seoOrigin() + '/sitemaps/' + file)}</loc></sitemap>`).join('') + '</sitemapindex>';
}

export async function sitemapFile(file: string): Promise<string | null> {
  let pages: { path: string; modified?: string }[];
  if (file === 'pages.xml') {
    const legal = legalConfiguration();
    pages = PUBLIC_STATIC_PATHS.filter(path => legal.address && legal.contact || !['/terms', '/privacy', '/refunds'].includes(path)).map(path => ({ path }));
  } else {
    const match = file.match(/^(prompts|categories)-([1-9]\d*)\.xml$/);
    if (!match || !Number.isSafeInteger(Number(match[2])) || Number(match[2]) > 1000000) return null;
    const kind = match[1] as 'prompts' | 'categories';
    const result = await getIdentityPool().query<{ id: string; slug: string; updated_at: unknown }>(
      `SELECT ${kind === 'prompts' ? 'id' : 'slug'},updated_at FROM ${table(kind)} WHERE ${kind === 'prompts' ? publicPrompts : "status='approved'"} ORDER BY ${kind === 'prompts' ? 'id' : 'slug'} LIMIT $1 OFFSET $2`, [CHUNK, (Number(match[2]) - 1) * CHUNK]);
    if (!result.rows.length) return null;
    pages = result.rows.map(row => ({ path: kind === 'prompts' ? '/prompts/' + row.id : '/explore/' + encodeURIComponent(row.slug), modified: dateToIso(row.updated_at) ?? undefined }));
  }
  const origin = seoOrigin();
  return '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">' + pages.flatMap(page => {
    const alternates = (['en', 'fr'] as const).map(lang => `<xhtml:link rel="alternate" hreflang="${lang}" href="${xml(origin + localizedPublicPath(page.path, lang))}"/>`).join('') + `<xhtml:link rel="alternate" hreflang="x-default" href="${xml(origin + localizedPublicPath(page.path, 'en'))}"/>`;
    return (['en', 'fr'] as const).map(lang => `<url><loc>${xml(origin + localizedPublicPath(page.path, lang))}</loc>${page.modified ? `<lastmod>${xml(page.modified)}</lastmod>` : ''}${alternates}</url>`);
  }).join('') + '</urlset>';
}
