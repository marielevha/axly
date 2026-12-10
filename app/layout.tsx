import type { ReactNode } from 'react';
import './globals.css';
import { AppFeatures } from '@/components/axly/AppFeatures';
import { communityOnlyEnabled } from '@/lib/app-features';
import { ToastViewport } from '@/components/axly/ToastViewport';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Axly — Where Prompts Connect',
  description:
    "Balancez vos meilleurs prompts IA, dénichez des pépites et grimpez sur le podium — le playground de votre équipe.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=DM+Sans:wght@400;500;700&display=swap" rel="stylesheet" />
        <link
          rel="icon"
          href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='20' fill='%23EB6739'/%3E%3Ccircle cx='22' cy='26' r='4' fill='%23FED7AA'/%3E%3Ccircle cx='42' cy='26' r='4' fill='%23FED7AA'/%3E%3Cpath d='M24 38 q8 8 16 0' stroke='%23012D48' stroke-width='3.5' fill='none' stroke-linecap='round'/%3E%3Cpath d='M10 20 q-4 6 0 12' stroke='%23FED7AA' stroke-width='4' fill='none' stroke-linecap='round'/%3E%3Cpath d='M54 20 q4 6 0 12' stroke='%23FED7AA' stroke-width='4' fill='none' stroke-linecap='round'/%3E%3C/svg%3E"
        />
      </head>
      <body suppressHydrationWarning>
        <AppFeatures communityOnly={communityOnlyEnabled()}>{children}<ToastViewport /></AppFeatures>
      </body>
    </html>
  );
}
