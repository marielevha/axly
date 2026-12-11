import { oauthRoute } from '@/lib/mcp-oauth-http';
export const runtime = 'nodejs';
export const GET = (req: Request) => oauthRoute(req, 'connections');
export const DELETE = (req: Request) => oauthRoute(req, 'connections');
