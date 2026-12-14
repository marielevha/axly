import { PublicPricingPage } from '@/components/axly/PublicPricingPage';
import { publicPricingPlans } from '@/lib/public-pricing';
import { publicPageMetadata } from '@/lib/public-page-metadata';
export const dynamic='force-dynamic';
export const generateMetadata=()=>publicPageMetadata('pricing');
export default async function Page() {
  return <PublicPricingPage plans={await publicPricingPlans()} />;
}
