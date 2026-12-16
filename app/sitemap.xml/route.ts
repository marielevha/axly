import { sitemapIndex } from '@/lib/seo-sitemaps';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';
export async function GET() {
  try { return new Response(await sitemapIndex(), { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'no-store' } }); }
  catch {
    logger.warn('seo.sitemap_unavailable');
    return new Response('Sitemap temporarily unavailable.', { status: 503, headers: { 'retry-after': '60', 'cache-control': 'no-store' } });
  }
}
