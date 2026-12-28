import { positiveInteger } from './pagination';

/** Server-only configuration. Clients use the metadata returned by each API. */
export const paginationSettings = {
  explore: ['AXLY_PAGE_SIZE_EXPLORE', 12], mine: ['AXLY_PAGE_SIZE_MY_PROMPTS', 12], favorites: ['AXLY_PAGE_SIZE_FAVORITES', 12],
  collections: ['AXLY_PAGE_SIZE_COLLECTIONS', 12], collectionPrompts: ['AXLY_PAGE_SIZE_COLLECTION_PROMPTS', 10],
  activity: ['AXLY_PAGE_SIZE_ACTIVITY', 20], members: ['AXLY_PAGE_SIZE_MEMBERS', 12], notifications: ['AXLY_PAGE_SIZE_NOTIFICATIONS', 20],
  comments: ['AXLY_PAGE_SIZE_COMMENTS', 10], reviews: ['AXLY_PAGE_SIZE_REVIEWS', 10], accounts: ['AXLY_PAGE_SIZE_ACCOUNTS', 25],
  assignments: ['AXLY_PAGE_SIZE_BADGE_ASSIGNMENTS', 25], history: ['AXLY_PAGE_SIZE_AUDIT_HISTORY', 25],
  trash: ['AXLY_PAGE_SIZE_TRASH', 25], mail: ['AXLY_PAGE_SIZE_MAIL', 25], contributions: ['AXLY_PAGE_SIZE_CONTRIBUTIONS', 25], reports: ['AXLY_PAGE_SIZE_REPORTS', 25],
} as const;
export type PaginationKey = keyof typeof paginationSettings;
export function pageSizeFor(key: PaginationKey, env: Record<string, string | undefined> = process.env): number {
  const [name, fallback] = paginationSettings[key];
  const raw = env[name];
  const parsed = positiveInteger(raw, fallback, 100);
  return parsed;
}
