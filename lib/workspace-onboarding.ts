import type { WorkspaceSummary } from './workspace-types';

/** Once creation succeeds, any payment failure must lead back to that workspace. */
export async function createWorkspaceAndOpenCheckout(
  create: () => Promise<{workspace: WorkspaceSummary}>,
  checkout: (workspace: WorkspaceSummary) => Promise<{url?: string}>,
): Promise<string> {
  const {workspace} = await create();
  try {
    const payment = await checkout(workspace);
    if (payment.url) return payment.url;
  } catch { /* The workspace exists; never invite the user to submit creation again. */ }
  return `/w/${workspace.slug}/billing?created=1&checkout=unavailable`;
}
