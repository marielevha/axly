import { sitemapFile } from '@/lib/seo-sitemaps';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';
export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  try {
    const content = await sitemapFile((await params).file);
    return content ? new Response(content, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'no-store' } }) : new Response('Not found.', { status: 404 });
  } catch {
    logger.warn('seo.sitemap_unavailable');
    return new Response('Sitemap temporarily unavailable.', { status: 503, headers: { 'retry-after': '60', 'cache-control': 'no-store' } });
  }
}
