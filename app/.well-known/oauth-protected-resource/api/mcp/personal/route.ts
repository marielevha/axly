import { oauthMetadata } from '@/lib/mcp-oauth-http';
export const dynamic = 'force-dynamic';
export const GET = (req: Request) => oauthMetadata('resource', req);
