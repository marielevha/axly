import type { WorkspaceSummary, WorkspaceBillingResult } from './workspace-types';

/** Once creation succeeds, any payment failure must lead back to that workspace. */
export async function createWorkspaceAndOpenCheckout(
  create: () => Promise<{workspace: WorkspaceSummary}>,
  checkout: (workspace: WorkspaceSummary) => Promise<WorkspaceBillingResult>,
): Promise<string> {
  const {workspace} = await create();
  try {
    const payment = await checkout(workspace);
    // The billing screen resumes the reserved session and opens it inside Axly.
    if (payment.url && payment.provider === 'creem') return `/w/${workspace.slug}/billing?created=1&checkout=embedded`;
    if (payment.url) return payment.url;
  } catch { /* The workspace exists; never invite the user to submit creation again. */ }
  return `/w/${workspace.slug}/billing?created=1&checkout=unavailable`;
}
