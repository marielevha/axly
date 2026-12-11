import { oauthRoute } from '@/lib/mcp-oauth-http';
export const runtime = 'nodejs';
export const GET = (req: Request) => oauthRoute(req, 'consent');
export const POST = (req: Request) => oauthRoute(req, 'consent');
