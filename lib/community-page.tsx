import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { AxlyApp } from '@/components/axly/AxlyApp';
import { ProductIntro } from '@/components/axly/ProductIntro';
import { publicPageData } from '@/lib/public-page-data';
import { isKnownPrivatePage, PUBLIC_ID } from '@/lib/public-routes';
import { publicLanguage, seoMetadata } from '@/lib/seo-metadata';
import { translate } from '@/lib/translations';
import { getSessionFromRequest } from '@/lib/auth/session';
import { getIdentityPool } from '@/lib/db';
import { databaseProvider } from '@/lib/database-config';

export type CommunityPageProps = { params: Promise<{ slug?: string[] }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

function route(slug: string[]) {
  if (slug.length === 0) return { view: 'dashboard' as const, value: '', path: '/' };
  if (slug[0] === 'explore' && slug.length <= 2) return { view: 'explore' as const, value: slug[1] ?? '', path: '/explore' + (slug[1] ? '/' + encodeURIComponent(slug[1]) : '') };
  if (slug[0] === 'prompts' && slug.length === 2 && PUBLIC_ID.test(slug[1])) return { view: 'prompt' as const, value: slug[1], path: '/prompts/' + slug[1] };
  return null;
}

async function ownsUnlistedPrompt(id: string): Promise<boolean> {
  const incoming = await headers();
  const user = await getSessionFromRequest(new Request('https://axly.invalid', { headers: { cookie: incoming.get('cookie') ?? '' } }));
  if (!user?.email) return false;
  const table = databaseProvider === 'postgres' ? 'public.prompts' : 'prompts';
  const result = await getIdentityPool().query(`SELECT id FROM ${table} WHERE id=$1 AND author_email=$2 AND deleted_at IS NULL`, [id, user.email]);
  return result.rows.length > 0;
}

export async function communityMetadata({ params, searchParams }: CommunityPageProps) {
  const { slug = [] } = await params;
  const path = '/' + slug.join('/');
  const lang = await publicLanguage();
  const page = route(slug);
  if (!page) {
    if (['/leaderboard', '/community'].includes(path)) return seoMetadata(path, lang, translate(lang, path === '/leaderboard' ? 'seo.podium.title' : 'seo.club.title'), translate(lang, path === '/leaderboard' ? 'seo.podium.description' : 'seo.club.description'));
    if (!isKnownPrivatePage(path)) notFound();
    return { robots: { index: false, follow: false } };
  }
  const data = await publicPageData(page.view, page.value, lang);
  const index = !data.unavailable && Object.keys(await searchParams).length === 0;
  if (page.view === 'prompt') {
    if (!data.unavailable && !data.prompt) {
      if (!await ownsUnlistedPrompt(page.value)) notFound();
      return { title: translate(lang, 'seo.private.title'), robots: { index: false, follow: false } };
    }
    return seoMetadata(page.path, lang, data.prompt ? `${data.prompt.title} · Axly` : translate(lang, 'seo.prompt.title'), data.prompt?.description.slice(0, 180) || translate(lang, 'seo.prompt.description'), index && Boolean(data.prompt));
  }
  const category = data.categories.find(c => c.slug === page.value);
  if (page.value && !category && !data.unavailable) notFound();
  return seoMetadata(page.path, lang,
    category ? translate(lang, 'seo.category.title', { name: category.name }) : translate(lang, page.view === 'dashboard' ? 'seo.home.title' : 'seo.explore.title'),
    category?.description || translate(lang, page.view === 'dashboard' ? 'seo.home.description' : 'seo.explore.description'), index);
}

export async function CommunityPage({ params }: CommunityPageProps) {
  const { slug = [] } = await params;
  const page = route(slug);
  if (!page) {
    const path = '/' + slug.join('/');
    if (!['/leaderboard', '/community'].includes(path) && !isKnownPrivatePage(path)) notFound();
    return <AxlyApp />;
  }
  const data = await publicPageData(page.view, page.value, await publicLanguage());
  if (!data.unavailable && page.view === 'prompt' && !data.prompt && !await ownsUnlistedPrompt(page.value)) notFound();
  if (!data.unavailable && page.view === 'explore' && page.value && !data.categories.some(c => c.slug === page.value)) notFound();
  return <AxlyApp initialPublic={data} homeIntro={page.view === 'dashboard' ? <ProductIntro /> : undefined} />;
}
