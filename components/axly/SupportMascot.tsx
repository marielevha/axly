"use client";
import { useI18n } from "@/lib/i18n";

import { translate } from "@/lib/translations";
import { AxlyMascot } from '@/components/axly/AxlyMascot';
export function SupportMascot({ celebrate = false, className = '' }: { celebrate?: boolean; className?: string }) {
  const { lang } = useI18n();

  return <div className={`relative mx-auto aspect-square w-56 max-w-full ${className}`} role="img" aria-label={translate(lang, "components.axly.SupportMascot.axly.smiling.and.holding.a.cup.of.coffee")}>
    <div className="absolute inset-2 rotate-6 rounded-[42%_58%_65%_35%] bg-[#FED7AA]" />
    <span className="absolute right-1 top-5 text-3xl" aria-hidden="true">✦</span><span className="absolute bottom-9 left-0 text-xl text-brand" aria-hidden="true">✧</span>
    <div className={celebrate ? 'motion-safe:animate-[bounce_1.2s_ease-in-out_2]' : ''}><AxlyMascot variant="happy" size={224} className="relative h-auto w-full" /></div>
    <svg className="absolute bottom-1 left-1/2 w-32 -translate-x-1/2" viewBox="0 0 140 100" aria-hidden="true"><path d="M102 36h12c25 0 22 35-3 35H99" fill="none" stroke="#012D48" strokeWidth="7"/><path d="M30 31h75v34a29 29 0 0 1-29 29H59a29 29 0 0 1-29-29z" fill="#fff" stroke="#012D48" strokeWidth="4"/><ellipse cx="67.5" cy="32" rx="37.5" ry="8" fill="#AD6944" stroke="#012D48" strokeWidth="4"/><path d="M58 68c-15-12 4-22 10-11 7-12 25-1 9 11l-9 8z" fill="#EB6739"/><path d="M49 19c-9-9 8-10 0-18M70 18c-8-9 8-9 1-17M90 19c-7-7 6-10 0-16" stroke="#EB6739" strokeWidth="3" fill="none" strokeLinecap="round"/><ellipse cx="30" cy="61" rx="11" ry="7" fill="#FED7AA" stroke="#EB6739" strokeWidth="2"/><ellipse cx="105" cy="61" rx="11" ry="7" fill="#FED7AA" stroke="#EB6739" strokeWidth="2"/></svg>
  </div>;
}
