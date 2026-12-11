import { oauthRoute } from '@/lib/mcp-oauth-http';
export const runtime = 'nodejs';
export const POST = (req: Request) => oauthRoute(req, 'register');
