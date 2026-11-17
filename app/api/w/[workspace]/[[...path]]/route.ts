import { dispatchWorkspace } from '@/lib/workspace-dispatch';
type Context = { params: Promise<{ workspace: string; path?: string[] }> };
async function run(req: Request, { params }: Context) { const value = await params; return dispatchWorkspace(req, value.workspace, value.path ?? []); }
export const GET = run;
export const POST = run;
export const PATCH = run;
export const DELETE = run;
