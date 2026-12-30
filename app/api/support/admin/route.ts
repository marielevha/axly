import { supportAdminOverview, mutateSupportAdmin, supportInput, supportFailure } from '@/lib/support';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  try { return Response.json(await supportAdminOverview(req), { headers: { 'cache-control': 'private, no-store' } }); }
  catch (error) { return supportFailure(error, req); }
}
export async function PATCH(req: Request) {
  try { await mutateSupportAdmin(req, await supportInput(req)); return Response.json({ updated: true }); }
  catch (error) { return supportFailure(error, req); }
}
