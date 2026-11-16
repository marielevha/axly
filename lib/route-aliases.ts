/** French bookmarks redirect to canonical English page addresses. */
const aliases: Record<string, string> = {
  explorer: 'explore', podium: 'leaderboard', labo: 'lab', pepites: 'gems',
  club: 'community', analytique: 'analytics', parametres: 'settings',
  nouveau: 'new', connexion: 'login', comptes: 'accounts',
};
export function englishPagePath(pathname: string): string | null {
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length === 1 && aliases[parts[0]]) return '/' + aliases[parts[0]];
  if (parts.length === 2 && parts[0] === 'explorer') return '/explore/' + parts[1];
  if (parts.length === 3 && parts[0] === 'prompts' && parts[2] === 'modifier') return '/prompts/' + parts[1] + '/edit';
  return null;
}
