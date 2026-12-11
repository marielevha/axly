import { handleMcp } from '@/lib/mcp-http';
import { callCommunityTool } from '@/lib/mcp-community';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleMcp(req, callCommunityTool);
export const GET = (req: Request) => handleMcp(req, callCommunityTool);
export const DELETE = (req: Request) => handleMcp(req, callCommunityTool);
