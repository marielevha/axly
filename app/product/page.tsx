import { PublicProductPage } from '@/components/axly/PublicProductPage';
import { publicPageMetadata } from '@/lib/public-page-metadata';

export const generateMetadata = () => publicPageMetadata('product');

export default function Page() {
  return <PublicProductPage />;
}
