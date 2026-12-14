/** Runtime flag: restart the server after changing the environment. */
export function communityOnlyEnabled(): boolean {
  return process.env.AXLY_COMMUNITY_ONLY === 'true';
}
export function supportEnabled(): boolean {
  return !communityOnlyEnabled() && process.env.AXLY_SUPPORT_ENABLED === 'true';
}
export function isSupportFeaturePath(path: string): boolean {
  try { path = decodeURIComponent(path).toLowerCase(); } catch { return false; }
  return /^\/(?:support|contributions)(?:\/|$)/.test(path) || /^\/api\/support(?:\/|$)/.test(path);
}

export function isExtendedFeaturePath(path: string): boolean {
  try { path = decodeURIComponent(path).toLowerCase(); } catch { return false; }
  return /^\/(?:support|contributions|teams|members|billing|w|invite)(?:\/|$)/.test(path)
    || /^\/api\/(?:support|billing|workspaces|invitations|w)(?:\/|$)/.test(path)
    || /^\/api\/platform\/organizations(?:\/|$)/.test(path)
    || /^\/api\/community\/catalog(?:\/|$)/.test(path)
    || /^\/api\/prompts\/[^/]+\/reuse(?:\/|$)/.test(path);
}
