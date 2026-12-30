import { inCommunity } from '@/lib/workspace-context';
import { inMcpWorkspace } from '@/lib/mcp-teams';
import { authorizedGrant, oauthLimit, OAuthError, type OAuthIdentity } from '@/lib/mcp-oauth';
import { createCategoryProposal, CategoryProposalError } from '@/lib/category-proposals';
import { McpToolError, type McpTool } from '@/lib/mcp-tool-types';
import { translate } from '@/lib/translations';
export const categoryTools: McpTool[] = [{
  name: 'propose_category', description: translate('en', 'McpCategories.proposeDescription'),
  inputSchema: { type: 'object', properties: {
    workspace: { type: 'string', maxLength: 63, pattern: '^(community|[a-z0-9][a-z0-9-]{1,62})$' },
    name: { type: 'string', minLength: 2, maxLength: 60 }, description: { type: 'string', maxLength: 200 },
  }, required: ['workspace', 'name'], additionalProperties: false },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}];
export async function proposeMcpCategory(args: Record<string, unknown>, identity: OAuthIdentity) {
  // Re-read the grant, including credentials, expiry, selected organizations and revocation.
  const current = await authorizedGrant(identity.grantId, identity.userId);
  if (!current) throw new McpToolError(translate('en', "lib.mcplocalization.connection.expired.or.revoked"), "lib.mcplocalization.connection.expired.or.revoked");
  if (!current.scopes.includes('categories:propose')) throw new McpToolError(translate('en', "lib.mcplocalization.this.write.permission.was.not.authorized"), "lib.mcplocalization.this.write.permission.was.not.authorized");
  try { await oauthLimit('category-proposal:' + current.userId, 10, 60000); }
  catch (error) {
    if (error instanceof OAuthError && error.code === 'slow_down') throw new McpToolError(translate('en', 'McpCategories.rateLimit'), 'McpCategories.rateLimit');
    throw error;
  }
  const workspace = String(args.workspace);
  const execute = async () => {
    try {
      const category = await createCategoryProposal(args, current);
      return { created: true, workspace, category, message: translate('en', 'McpCategories.proposed') };
    } catch (error) {
      if (!(error instanceof CategoryProposalError)) throw error;
      // Retrying cannot create a duplicate. Only disclose IDs already usable by this author.
      if (error.existing) return { created: false, workspace, category: error.existing, message: translate('en', 'McpCategories.reused') };
      throw new McpToolError(error.message, error.key, error.params);
    }
  };
  return workspace === 'community' ? inCommunity(execute) : inMcpWorkspace(current, workspace, true, execute);
}
