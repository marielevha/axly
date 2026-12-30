import { supportPublic, supportFailure } from '@/lib/support';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  try { return Response.json(await supportPublic(), { headers: { 'cache-control': 'no-store' } }); }
  catch (error) { return supportFailure(error, req); }
}
