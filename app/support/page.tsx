import { SupportPage } from '@/components/axly/SupportPage';
import { supportPublic } from '@/lib/support';
export const dynamic = 'force-dynamic';
export default async function Page() { return <SupportPage initialData={await supportPublic()} />; }
