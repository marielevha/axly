import { mcpLanguage } from '@/lib/mcp-localization';
import { translate } from '@/lib/translations';
import { publicPaddleConfiguration, paddleSelected } from '@/lib/paddle-config';
export async function GET(req: Request) {
  if (!paddleSelected()) return Response.json({error:translate(mcpLanguage(req), "api.paddle.disabled")},{status:404});
  try { return Response.json(publicPaddleConfiguration(),{headers:{'cache-control':'no-store'}}); }
  catch { return Response.json({error:translate(mcpLanguage(req), "api.paddle.environmentMissing")},{status:503}); }
}
