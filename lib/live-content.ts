import { sql } from 'drizzle-orm';

/** Shared predicates for ORM reads/writes; raw SQL uses the same parent rules. */
export function liveContent(table: string) {
  const prompt = 'SELECT id FROM prompts WHERE deleted_at IS NULL';
  if (table === 'prompts' || table === 'collections') return sql.raw(`${table}.deleted_at IS NULL`);
  if (table === 'collectionPrompts') return sql.raw(`collection_prompts.collection_id IN (SELECT id FROM collections WHERE deleted_at IS NULL) AND collection_prompts.prompt_id IN (${prompt})`);
  const tables: Record<string, string> = { reviews: 'reviews', comments: 'comments', favorites: 'favorites', promptCopies: 'prompt_copies', promptViews: 'prompt_views', promptVersions: 'prompt_versions' };
  if (tables[table]) return sql.raw(`${tables[table]}.prompt_id IN (${prompt})`);
  if (table === 'commentReactions') return sql.raw(`comment_reactions.comment_id IN (SELECT id FROM comments WHERE prompt_id IN (${prompt}))`);
  if (table === 'activities') return sql.raw(`(activities.prompt_id IS NULL OR activities.prompt_id IN (${prompt})) AND (activities.type<>'collection' OR activities.collection_id IN (SELECT id FROM collections WHERE deleted_at IS NULL))`);
  if (table === 'notifications') return sql.raw(`(notifications.prompt_id IS NULL OR notifications.prompt_id IN (${prompt}))`);
  throw new Error('Unsupported live content table');
}
