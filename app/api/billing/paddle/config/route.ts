import { publicPaddleConfiguration, paddleSelected } from '@/lib/paddle-config';
export async function GET() {
  if (!paddleSelected()) return Response.json({error:'Paddle is disabled.'},{status:404});
  try { return Response.json(publicPaddleConfiguration(),{headers:{'cache-control':'no-store'}}); }
  catch { return Response.json({error:'Paddle environment is not configured.'},{status:503}); }
}
