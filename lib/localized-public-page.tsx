import { CommunityPage, communityMetadata, type CommunityPageProps } from '@/lib/community-page';
import { PublicProductPage } from '@/components/axly/PublicProductPage';
import { PublicPricingPage } from '@/components/axly/PublicPricingPage';
import { LegalPage, type LegalPageKind } from '@/components/axly/LegalPage';
import { legalConfiguration, legalPageDetails } from '@/lib/legal-config';
import { publicPricingPlans } from '@/lib/public-pricing';
import { publicPageMetadata } from '@/lib/public-page-metadata';

function special(slug: string[]) {
  return slug.length === 1 && ['product', 'pricing', 'terms', 'privacy', 'refunds'].includes(slug[0]) ? slug[0] as 'product' | 'pricing' | LegalPageKind : null;
}

export async function localizedPublicMetadata(props: CommunityPageProps) {
  const kind = special((await props.params).slug ?? []);
  if (!kind) return communityMetadata(props);
  if (kind === 'product' || kind === 'pricing') return publicPageMetadata(kind);
  const details = legalConfiguration();
  return publicPageMetadata(kind, Boolean(details.operator && details.address && details.contact));
}

export async function LocalizedPublicPage(props: CommunityPageProps) {
  const kind = special((await props.params).slug ?? []);
  if (!kind) return CommunityPage(props);
  if (kind === 'product') return <PublicProductPage />;
  if (kind === 'pricing') return <PublicPricingPage plans={await publicPricingPlans()} />;
  return <LegalPage kind={kind} details={legalPageDetails()} />;
}
