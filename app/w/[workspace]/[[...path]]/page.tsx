import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { AxlyApp } from '@/components/axly/AxlyApp';
import { identity, workspaceFor } from '@/lib/workspaces';
import { isWorkspaceAppPath } from '@/lib/public-routes';
export const dynamic = 'force-dynamic';
export default async function WorkspacePage({ params }: { params: Promise<{ workspace: string; path?: string[] }> }) {
  const { workspace, path = [] } = await params;
  if (!isWorkspaceAppPath(path)) notFound();
  try { const user = await identity(new Request('http://localhost', { headers: await headers() })); const initialWorkspace = await workspaceFor(workspace,user.id); return <AxlyApp initialWorkspace={initialWorkspace} />; }
  catch { notFound(); }
}
