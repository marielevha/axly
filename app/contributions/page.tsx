import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { LangProvider } from '@/lib/i18n';
import { requireSupportAdmin } from '@/lib/support';
import { SupportError } from '@/lib/support-payment';
import { ContributionsView } from '@/components/axly/ContributionsView';
export const dynamic = 'force-dynamic';
export default async function Page() {
  try { await requireSupportAdmin(new Request('http://localhost/contributions', { headers: await headers() })); }
  catch (error) { if (error instanceof SupportError && error.status === 401) redirect('/login?next=%2Fcontributions'); notFound(); }
  return <LangProvider><main className="mx-auto min-h-screen max-w-7xl bg-page p-4 text-ink sm:p-8"><a href="/accounts" className="mb-6 inline-block text-sm font-semibold text-brand">← Administration Axly</a><ContributionsView /></main></LangProvider>;
}
