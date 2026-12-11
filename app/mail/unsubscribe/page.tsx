import { LangProvider } from '@/lib/i18n';
import { MailUnsubscribe } from '@/components/axly/MailUnsubscribe';
export const metadata = { robots: { index: false, follow: false } };
export default function Page() { return <LangProvider><MailUnsubscribe /></LangProvider>; }
