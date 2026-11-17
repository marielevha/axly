import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { AxlyApp } from '@/components/axly/AxlyApp';
import { identity, workspaceFor } from '@/lib/workspaces';
export const dynamic = 'force-dynamic';
export default async function WorkspacePage({ params }: { params: Promise<{ workspace: string }> }) {
  const { workspace } = await params;
  try { const user = await identity(new Request('http://localhost', { headers: await headers() })); await workspaceFor(workspace, user.id); }
  catch { notFound(); }
  return <AxlyApp />;
}
