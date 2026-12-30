import { identity, workspaceFailure } from '@/lib/workspaces';
import { workspaceSlugAvailability } from '@/lib/workspace-slug-availability';

export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  try {
    await identity(req);
    const slug = new URL(req.url).searchParams.get('slug') ?? '';
    return Response.json(await workspaceSlugAvailability(slug), { headers: { 'cache-control': 'private, no-store' } });
  } catch (error) {
    const response = workspaceFailure(error, req);
    response.headers.set('cache-control', 'private, no-store');
    return response;
  }
}
