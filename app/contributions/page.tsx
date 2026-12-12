import { cookies } from "next/headers";
import { resolveLanguage, LANG_COOKIE } from "@/lib/language";

import { translate } from "@/lib/translations";
import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { requireSupportAdmin } from '@/lib/support';
import { SupportError } from '@/lib/support-payment';
import { ContributionsView } from '@/components/axly/ContributionsView';
export const dynamic = 'force-dynamic';
export default async function Page() {
  const lang = resolveLanguage((await cookies()).get(LANG_COOKIE)?.value);

  try { await requireSupportAdmin(new Request('http://localhost/contributions', { headers: await headers() })); }
  catch (error) { if (error instanceof SupportError && error.status === 401) redirect('/login?next=%2Fcontributions'); notFound(); }
  return <><main className="mx-auto min-h-screen max-w-7xl bg-page p-4 text-ink sm:p-8"><a href="/accounts" className="mb-6 inline-block text-sm font-semibold text-brand">{translate(lang, "app.contributions.page.axly.administration")}</a><ContributionsView /></main></>;
}
