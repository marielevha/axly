import { AccountRecoveryPage } from '@/components/auth/AccountRecoveryPage';
export const metadata = { referrer: 'no-referrer' as const };
export default function Page() { return <AccountRecoveryPage mode="forgot" />; }
