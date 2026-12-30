import { translate } from '@/lib/translations';
import { categoryTools, proposeMcpCategory } from '@/lib/mcp-categories';
import { personalToolDefinitions, personalToolAllowed, callPersonalTool } from '@/lib/mcp-personal';
import { teamsTools, callTeamsTool } from '@/lib/mcp-teams';
import { actionTools, prepareAction, actionStatus } from '@/lib/mcp-actions';
import type { OAuthIdentity } from '@/lib/mcp-oauth';
import { communityOnlyEnabled } from '@/lib/app-features';
import { McpToolError } from '@/lib/mcp-tool-types';

export const authorizedTools = [...personalToolDefinitions, ...teamsTools, ...actionTools, ...categoryTools];
export function authorizedToolAllowed(name: string, identity: OAuthIdentity) {
  if (personalToolDefinitions.some(t => t.name === name)) return personalToolAllowed(name, identity);
  if (teamsTools.some(t => t.name === name)) return !communityOnlyEnabled() && identity.scopes.includes('teams:read');
  const permissions = identity.scopes.filter(s => s.startsWith('prompts:') || !communityOnlyEnabled() && s.startsWith('teams:'));
  if (name === 'propose_category') return identity.scopes.includes('categories:propose');
  if (name === 'get_mcp_action') return permissions.some(s => s.endsWith(':write') || s.endsWith(':publish'));
  if (name === 'publish_prompt') return permissions.some(s => s.endsWith(':publish'));
  if (['create_prompt','update_prompt'].includes(name)) return permissions.some(s => s.endsWith(':write'));
  return false;
}
export async function callAuthorizedTool(name: string, args: Record<string, unknown>, identity: OAuthIdentity) {
  if (!authorizedToolAllowed(name, identity)) throw new McpToolError(translate('en', "lib.mcplocalization.insufficient.permission"), "lib.mcplocalization.insufficient.permission");
  if (personalToolDefinitions.some(t => t.name === name)) return callPersonalTool(name, args, identity);
  if (teamsTools.some(t => t.name === name)) return callTeamsTool(name, args, identity);
  if (name === 'propose_category') return proposeMcpCategory(args, identity);
  if (name === 'get_mcp_action') return actionStatus(String(args.id), identity);
  return prepareAction(name, args, identity);
}
