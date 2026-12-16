'use client';

import Link from 'next/link';
import type { ComponentProps } from 'react';
import { useI18n } from '@/lib/i18n';
import { localizedPublicPath } from '@/lib/public-routes';

export function PublicLink({ href, ...props }: ComponentProps<typeof Link>) {
  const { lang } = useI18n();
  return <Link {...props} href={typeof href === 'string' ? localizedPublicPath(href, lang) : href} />;
}
