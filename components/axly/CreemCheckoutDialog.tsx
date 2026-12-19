'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ExternalLink, Loader2, LockKeyhole, RotateCcw, X } from 'lucide-react';
import type { CreemCheckoutInlineHandle } from '@creem_io/embed';
import { useI18n } from '@/lib/i18n';
import { creemCheckoutUrl } from '@/lib/creem-checkout-url';
import { Button } from '@/components/axly/ui';

export interface CreemCheckoutSession { url: string; mode: 'test' | 'live'; workspaceName: string; planName: string }

/** Native modal supplies focus trapping and makes the workspace behind it inert. */
export function CreemCheckoutDialog({ session, onComplete, onDismiss }: {
  session: CreemCheckoutSession; onComplete: () => void; onDismiss: () => void;
}) {
  const { t, lang } = useI18n(), titleId = useId(), descriptionId = useId();
  const dialog = useRef<HTMLDialogElement>(null), container = useRef<HTMLDivElement>(null);
  const handle = useRef<CreemCheckoutInlineHandle | null>(null);
  const callbacks = useRef({onComplete,onDismiss}); callbacks.current = {onComplete,onDismiss};
  const [presentation] = useState(() => ({lang,theme:typeof document !== 'undefined' && document.documentElement.classList.contains('dark') ? 'dark' as const : 'light' as const}));
  const [attempt,setAttempt] = useState(0), [loading,setLoading] = useState(true), [failed,setFailed] = useState(false);
  let validated: ReturnType<typeof creemCheckoutUrl> | null = null;
  try { validated = creemCheckoutUrl(session.url,session.mode,presentation.theme,presentation.lang); } catch { /* Never embed or link to an untrusted URL. */ }
  const url = validated?.url, checkoutId = validated?.checkoutId;

  useEffect(() => {
    const element = dialog.current, focused = document.activeElement, overflow = document.body.style.overflow;
    if (!element) return;
    element.showModal(); document.body.style.overflow = 'hidden';
    return () => { element.close(); document.body.style.overflow = overflow; if (focused instanceof HTMLElement && focused.isConnected) focused.focus(); };
  },[]);

  useEffect(() => {
    let disposed = false, failedAttempt = false;
    setLoading(true); setFailed(false);
    const fail = () => { if (disposed) return; failedAttempt = true; handle.current?.destroy(); handle.current = null; setFailed(true); setLoading(false); };
    const timeout = window.setTimeout(fail,20000);
    if (!url || !container.current) { window.clearTimeout(timeout); fail(); return; }
    void import('@creem_io/embed').then(sdk => {
      if (disposed || failedAttempt || !container.current) return;
      handle.current = sdk.mount({container:container.current,checkoutUrl:url,theme:presentation.theme,locale:presentation.lang,
        onReady:() => { if (disposed || failedAttempt) return; window.clearTimeout(timeout); setLoading(false); },
        onComplete:detail => {
          if (disposed) return;
          // Destroy synchronously: this cancels the SDK's pending merchant redirect.
          handle.current?.destroy(); handle.current = null; window.clearTimeout(timeout);
          if (detail.checkoutId !== checkoutId) { fail(); return; }
          // UX callback only. The parent re-fetches the webhook-backed subscription.
          callbacks.current.onComplete();
        },
      });
      const iframe = container.current.querySelector('iframe');
      if (iframe) { iframe.title = t('billing.embed.frameTitle'); iframe.addEventListener('error',fail,{once:true}); }
    }).catch(fail);
    return () => { disposed = true; window.clearTimeout(timeout); handle.current?.destroy(); handle.current = null; };
  },[url,checkoutId,attempt,presentation]);

  return <dialog ref={dialog} aria-labelledby={titleId} aria-describedby={descriptionId} aria-modal="true"
    onCancel={event=>{event.preventDefault();callbacks.current.onDismiss();}}
    onClick={event=>{if(event.target===event.currentTarget)callbacks.current.onDismiss();}}
    className="m-auto h-[calc(100dvh-1rem)] max-h-[960px] w-[calc(100%-1rem)] max-w-2xl overflow-hidden rounded-2xl border border-line bg-panel p-0 text-ink shadow-2xl backdrop:bg-black/65 sm:h-[calc(100dvh-3rem)] sm:w-[calc(100%-3rem)]">
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
        <div className="min-w-0"><h2 id={titleId} className="flex items-center gap-2 font-display text-base font-semibold"><LockKeyhole size={17} className="shrink-0 text-brand" />{t('billing.embed.title')}</h2><p id={descriptionId} className="mt-1 break-words text-xs text-subtle">{session.workspaceName} · {session.planName}{session.mode==='test' ? ` · ${t('components.axly.WorkspaceBillingPanel.stripe.test.mode')}` : ''}</p></div>
        <button type="button" aria-label={t('billing.embed.close')} className="shrink-0 rounded-lg p-2 text-subtle hover:bg-raised hover:text-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand" onClick={()=>callbacks.current.onDismiss()}><X size={18} /></button>
      </header>
      <div className="relative min-h-0 flex-1">
        {loading && <div role="status" className="absolute inset-0 z-10 flex items-center justify-center gap-2 bg-panel text-sm text-subtle"><Loader2 size={18} className="animate-spin" />{t('billing.embed.loading')}</div>}
        {failed && <div role="alert" className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center"><p className="max-w-md text-sm leading-7 text-subtle">{t('billing.embed.failed')}</p>{url && <Button variant="outline" onClick={()=>setAttempt(n=>n+1)}><RotateCcw size={15} />{t('billing.paddle.retry')}</Button>}</div>}
        <div ref={container} className={failed ? 'hidden' : 'h-full w-full'} />
      </div>
      <footer className="shrink-0 border-t border-line px-4 py-3 sm:px-5"><p className="text-[11px] leading-5 text-subtle">{t('billing.embed.secure')}</p>{url && <a href={url} target="_blank" rel="noopener noreferrer" onClick={()=>callbacks.current.onDismiss()} className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-brand underline underline-offset-4"><ExternalLink size={13} />{t('billing.embed.fallback')}</a>}</footer>
    </div>
  </dialog>;
}
