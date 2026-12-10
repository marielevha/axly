/** Runtime flag: restart the server after changing the environment. */
export function communityOnlyEnabled(): boolean {
  return process.env.AXLY_COMMUNITY_ONLY === 'true';
}

export function isExtendedFeaturePath(path: string): boolean {
  try { path = decodeURIComponent(path).toLowerCase(); } catch { return false; }
  return /^\/(?:support|contributions|studio|teams|members|billing|w|invite)(?:\/|$)/.test(path)
    || /^\/api\/(?:support|billing|studio|workspaces|invitations|w)(?:\/|$)/.test(path)
    || /^\/api\/platform\/organizations(?:\/|$)/.test(path)
    || /^\/api\/community\/catalog(?:\/|$)/.test(path)
    || /^\/api\/prompts\/[^/]+\/reuse(?:\/|$)/.test(path);
}
