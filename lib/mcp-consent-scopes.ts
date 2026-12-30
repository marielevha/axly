/** Only ordinary personal reads are selected by default. Every other right is explicit opt-in. */
export function defaultMcpConsentScopes(scopes: string[]) {
  return scopes.filter(scope => ['prompts:read', 'favorites:read', 'collections:read'].includes(scope));
}
