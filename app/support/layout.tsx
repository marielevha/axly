import type { ReactNode } from 'react';
import { LangProvider } from '@/lib/i18n';
export const metadata = { title: 'Un café pour Axly', referrer: 'no-referrer', robots: { index: false, follow: false } };
export default function SupportLayout({ children }: { children: ReactNode }) { return <LangProvider>{children}</LangProvider>; }
