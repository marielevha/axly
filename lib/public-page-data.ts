import { pageSizeFor } from './pagination-config';
import { cache } from 'react';
import { inCommunity } from '@/lib/workspace-context';
import { getCategoriesWithCounts, getKpis, getPromptById, getTopPrompts, listPrompts } from '@/lib/queries';
import { redactPublicIdentities } from '@/lib/public-identity';
import { translate } from '@/lib/translations';
import { logger } from '@/lib/logger';
import type { Category, Prompt } from '@/lib/types';
import type { StatsPayload } from '@/components/axly/DashboardView';
import type { Lang } from '@/lib/language';

export interface PublicPageData {
  view: 'dashboard' | 'explore' | 'prompt';
  categories: Category[];
  prompts: Prompt[];
  prompt?: Prompt | null;
  promptId?: string;
  category?: string | null;
  stats?: StatsPayload;
  unavailable?: boolean;
}

export const isIndexablePrompt = (p: Prompt | null): p is Prompt => Boolean(p && p.contentScope === 'community' && !p.organizationId && p.status === 'published' && p.visibility === 'team');

async function safePrompts(items: Prompt[], lang: Lang): Promise<Prompt[]> {
  const publicItems = items.filter(isIndexablePrompt);
  const redacted = await redactPublicIdentities(publicItems, translate(lang, 'identity.anonymous'), null) as Prompt[];
  // Server component props are serialized: never send an author's email or viewer state.
  return redacted.map(p => ({ ...p, authorEmail: '', isFavorite: false, myRating: null }));
}

/** Anonymous, request-memoized reads only: no seeding, counters, badge evaluation or session. */
export const publicPageData = cache(async (view: PublicPageData['view'], value: string, lang: Lang): Promise<PublicPageData> => inCommunity(async () => {
  const empty: PublicPageData = { view, categories: [], prompts: [], category: view === 'explore' ? value || null : null, ...(view === 'prompt' ? { promptId: value } : {}) };
  try {
    if (view === 'prompt') {
      const p = await getPromptById(value, null);
      return { ...empty, prompt: isIndexablePrompt(p) ? (await safePrompts([p], lang))[0] : null };
    }
    const [categories, items] = await Promise.all([
      getCategoriesWithCounts(),
      listPrompts({ viewerEmail: null, categorySlug: view === 'explore' ? value || undefined : undefined, sort: view === 'dashboard' ? 'newest' : 'popular', limit: view === 'explore' ? pageSizeFor('explore') : 12 }),
    ]);
    const prompts = await safePrompts(items, lang);
    if (view === 'explore') return { ...empty, categories, prompts };
    const [kpis, ranked] = await Promise.all([getKpis(), getTopPrompts('all', null, null, 3)]);
    const top = await safePrompts(ranked, lang);
    return { ...empty, categories, prompts, stats: { kpis, top3: top.map((prompt, i) => ({ rank: i + 1, prompt })), recent: prompts.slice(0, 4), trending: [], recommended: [], categories, promptOfDay: null, activity: [] } };
  } catch {
    logger.warn('seo.public_data_unavailable', { view });
    return { ...empty, unavailable: true };
  }
}));
