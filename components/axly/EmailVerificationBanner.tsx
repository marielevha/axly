"use client";
import { useState } from 'react';
import { MailCheck } from 'lucide-react';
import { apiSend } from '@/lib/client';
import { useI18n } from '@/lib/i18n';

/** Shown to signed-in Community members whose address is not confirmed yet. */
export function EmailVerificationBanner({ email }: { email: string | null }) {
  const { t } = useI18n();
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [error, setError] = useState('');
  async function resend() {
    setState('sending'); setError('');
    try { await apiSend('/api/auth/verify-email/request', 'POST', {}, { feedback: false }); setState('sent'); }
    catch (e) { setError(e instanceof Error ? e.message : t("EmailVerificationBanner.unable.to.send")); setState('error'); }
  }
  return <div role="status" className="mb-5 flex flex-col gap-3 rounded-xl border border-brand/30 bg-brand/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
    <div className="flex items-start gap-3">
      <MailCheck size={20} className="mt-0.5 shrink-0 text-brand" aria-hidden />
      <div>
        <p className="text-sm font-semibold text-ink">{t("EmailVerificationBanner.confirm.your.email.address")}</p>
        <p className="mt-1 text-xs leading-5 text-subtle">
          {t("EmailVerificationBanner.to.publish.comment.react.review.and.earn.badges")}
          <span className="break-all font-medium text-ink">{email ?? t("EmailVerificationBanner.your.address")}</span>
          {t("EmailVerificationBanner.meanwhile.you.can.explore.copy.prompts.and.write")}
        </p>
        {state === 'sent' && <p className="mt-1 text-xs font-medium text-brand">{t("EmailVerificationBanner.new.link.requested.check.your.spam.folder.too")}</p>}
        {state === 'error' && <p role="alert" className="mt-1 text-xs text-bad">{error}</p>}
      </div>
    </div>
    <button type="button" onClick={() => void resend()} disabled={state === 'sending' || state === 'sent'}
      className="h-9 shrink-0 cursor-pointer rounded-lg border border-brand/40 px-3 text-xs font-semibold text-brand transition-colors hover:bg-brand/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-default disabled:opacity-60">
      {state === 'sending' ? t("EmailVerificationBanner.sending") : state === 'sent' ? t("EmailVerificationBanner.link.sent") : t("EmailVerificationBanner.resend.email")}
    </button>
  </div>;
}
