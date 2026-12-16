import type { MetadataRoute } from 'next';
import { seoOrigin } from '@/lib/seo-origin';

export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/uploads/', '/w/', '/login', '/register', '/settings', '/lab', '/gems', '/badges', '/analytics', '/accounts', '/studio', '/new', '/members', '/teams/', '/billing', '/invite/', '/oauth/', '/mcp/', '/email-admin', '/support', '/contributions', '/forgot-password', '/reset-password', '/verify-email', '/mail/', '/paddle-checkout'] },
    sitemap: seoOrigin() + '/sitemap.xml',
  };
}
