import { LegalPage } from '@/components/axly/LegalPage';
import { legalConfiguration, legalPageDetails } from '@/lib/legal-config';
import { publicPageMetadata } from '@/lib/public-page-metadata';
export const generateMetadata=()=>{const c=legalConfiguration();return publicPageMetadata('refunds',Boolean(c.operator&&c.address&&c.contact));};
export default function Page(){return <LegalPage kind="refunds" details={legalPageDetails()} />;}
