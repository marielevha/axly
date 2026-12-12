"use client";
import { translate } from "@/lib/translations";


import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { BADGE_STATUS_LABELS, type BadgeStatus } from "@/lib/badge-rules";

export const inputCls =
  "h-9 w-full rounded-md border border-line bg-panel px-2.5 text-[13px] text-ink outline-none transition-colors placeholder:text-subtle/70 focus:border-brand focus-visible:ring-2 focus-visible:ring-brand/20";
export const selectCls = cn(inputCls, "cursor-pointer pr-7");
export const textareaCls =
  "w-full rounded-md border border-line bg-panel px-2.5 py-2 text-[13px] leading-relaxed text-ink outline-none transition-colors placeholder:text-subtle/70 focus:border-brand focus-visible:ring-2 focus-visible:ring-brand/20";

export function Field({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn("block space-y-1", className)}>
      <span className="block text-[12px] font-semibold text-ink">{label}</span>
      {children}
      {hint && <span className="block text-[11px] leading-snug text-subtle">{hint}</span>}
    </label>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full cursor-pointer items-start gap-3 rounded-lg border border-line bg-panel p-2.5 text-left transition-colors hover:border-brand/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
    >
      <span className={cn("relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors", checked ? "bg-brand" : "bg-line")}>
        <span className={cn("inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200", checked ? "translate-x-[18px]" : "translate-x-0.5")} />
      </span>
      <span className="min-w-0">
        <span className="block text-[13px] font-medium text-ink">{label}</span>
        {hint && <span className="block text-[11px] leading-snug text-subtle">{hint}</span>}
      </span>
    </button>
  );
}

const STATUS_STYLE: Record<BadgeStatus, string> = {
  draft: "bg-[#5C7080]/15 text-[#5C7080]",
  active: "bg-[#16A34A]/15 text-[#16A34A]",
  suspended: "bg-[#F59E0B]/15 text-[#B45309]",
  archived: "bg-[#012D48]/10 text-subtle",
};

export function StatusPill({ status, lang }: { status: BadgeStatus; lang: "fr" | "en" }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-semibold", STATUS_STYLE[status])}>
      {lang === "fr" ? BADGE_STATUS_LABELS[status].fr : BADGE_STATUS_LABELS[status].en}
    </span>
  );
}

export function fmtDate(iso: string | null | undefined, lang: "fr" | "en", withTime = false) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(lang === "fr" ? "fr-FR" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

/** ISO → value for <input type="datetime-local"> (local time). */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInput(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-[#DC2626]/30 bg-[#DC2626]/10 px-3 py-2 text-[12.5px] text-[#DC2626]">{children}</p>;
}

export const ACTION_LABELS: Record<string, { fr: string; en: string }> = {
  awarded_auto: { fr: translate('fr', "studio.shared.awarded.automatically"), en: translate('en', "studio.shared.awarded.automatically") },
  awarded_manual: { fr: translate('fr', "studio.shared.awarded.manually"), en: translate('en', "studio.shared.awarded.manually") },
  revoked: { fr: translate('fr', "studio.AssignmentsPanel.revoked"), en: translate('en', "studio.AssignmentsPanel.revoked") },
  restored: { fr: translate('fr', "studio.shared.restored"), en: translate('en', "studio.shared.restored") },
  recomputed_revoked: { fr: translate('fr', "studio.shared.revoked.on.recompute"), en: translate('en', "studio.shared.revoked.on.recompute") },
};
