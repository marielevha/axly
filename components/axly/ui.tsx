"use client";
import { scopedFetch } from '@/lib/workspace-client';
import { apiSend } from '@/lib/client';
import { notifyToast } from '@/lib/toasts';


import { ReactNode, useEffect, useRef, useState } from "react";
import { Star, Copy, Check, Bookmark, BookmarkCheck, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n, timeAgoTranslated } from "@/lib/i18n";
import { AxlyMascot, type MascotVariant } from "@/components/axly/AxlyMascot";

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------
export function Button({
  children,
  variant = "primary",
  size = "md",
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost" | "outline" | "danger";
  size?: "sm" | "md" | "lg";
}) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EB6739] disabled:opacity-50 disabled:cursor-not-allowed",
        size === "sm" && "h-8 px-3 text-[13px]",
        size === "md" && "h-10 px-4 text-sm",
        size === "lg" && "h-12 px-6 text-[15px]",
        variant === "primary" &&
          "bg-brand text-white shadow-chunky hover:-translate-y-[1px] active:translate-y-[2px] active:shadow-none",
        variant === "ghost" && "text-subtle hover:text-ink hover:bg-[var(--axly-elevated)]",
        variant === "outline" && "border border-line text-ink hover:border-brand hover:text-brand",
        variant === "danger" && "border border-bad/40 text-bad hover:bg-bad/10",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Card
// ---------------------------------------------------------------------------
export function Card({ children, className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "min-w-0 rounded-2xl border border-line bg-panel transition-all duration-200",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Star rating — display + interactive input
// ---------------------------------------------------------------------------
export function StarRating({
  value,
  count,
  size = 14,
  interactive = false,
  onRate,
}: {
  value: number;
  count?: number;
  size?: number;
  interactive?: boolean;
  onRate?: (rating: number) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const { t } = useI18n();
  return (
    <span className="inline-flex items-center gap-1">
      <span className="inline-flex" role={interactive ? "radiogroup" : undefined}>
        {[1, 2, 3, 4, 5].map((i) => {
          const filled = (hover ?? value) >= i - 0.5;
          if (!interactive) return <Star key={i} size={size} aria-hidden="true" className={filled ? "fill-[#F4C430] text-[#F4C430]" : "text-[var(--axly-muted)]"} strokeWidth={1.8} />;
          return (
            <button
              key={i}
              type="button"
              disabled={!interactive}
              aria-label={t(`Noter ${i} étoile${i > 1 ? "s" : ""}`, `Rate ${i} star${i > 1 ? "s" : ""}`)}
              onClick={(e) => {
                e.stopPropagation();
                onRate?.(i);
              }}
              onMouseEnter={() => interactive && setHover(i)}
              onMouseLeave={() => interactive && setHover(null)}
              className={cn("transition-transform", interactive && "cursor-pointer hover:scale-125")}
            >
              <Star
                size={size}
                className={filled ? "fill-[#F4C430] text-[#F4C430]" : "text-[var(--axly-muted)]"}
                strokeWidth={1.8}
              />
            </button>
          );
        })}
      </span>
      {count !== undefined && (
        <span className="text-xs text-subtle tabular-nums">
          {value > 0 ? value.toFixed(1) : "—"} ({count})
        </span>
      )}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Copy button with real clipboard write
// ---------------------------------------------------------------------------
export function CopyButton({
  text,
  promptId,
  onCopied,
  size = "sm",
  label,
  className,
}: {
  text: string;
  promptId?: string;
  onCopied?: (newCount?: number) => void;
  size?: "sm" | "md";
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { t } = useI18n();
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return (
    <Button
      variant="outline"
      size={size}
      className={className}
      onClick={async (e) => {
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          // clipboard may be blocked in iframes — fallback
          const ta = document.createElement("textarea");
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          let success=false;
          try { success=document.execCommand('copy'); } catch { /* Browser denied both clipboard methods. */ } finally { document.body.removeChild(ta); }
          if(!success){notifyToast('error',t('Impossible de copier le texte. Sélectionnez-le et copiez-le manuellement.','Unable to copy. Select the text and copy it manually.'));return;}
        }
        setCopied(true);
        notifyToast('success',t('Prompt copié','Prompt copied'));
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), 1600);
        if (promptId) {
          try {
            const res = await scopedFetch(`/api/prompts/${promptId}/copy`, { method: "POST" });
            if (res.ok) {
              const data = (await res.json()) as { copyCount?: number };
              onCopied?.(data.copyCount);
            } else {
              onCopied?.();
            }
          } catch {
            onCopied?.();
          }
        } else {
          onCopied?.();
        }
      }}
      title={t("Copier le prompt", "Copy prompt")}
    >
      {copied ? <Check size={14} className="text-ok" /> : <Copy size={14} />}
      <span>{copied ? t("Copié !", "Copied!") : label ?? t("Copier", "Copy")}</span>
    </Button>
  );
}

// ---------------------------------------------------------------------------
// Favorite toggle
// ---------------------------------------------------------------------------
export function FavoriteButton({
  promptId,
  active,
  onChange,
  signedIn = true,
  onSignIn,
}: {
  promptId: string;
  active: boolean;
  onChange?: (active: boolean) => void;
  signedIn?: boolean;
  onSignIn?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const { t } = useI18n();
  return (
    <button
      type="button"
      disabled={busy}
      aria-label={active ? t("Retirer des favoris", "Remove from favorites") : t("Ajouter aux favoris", "Add to favorites")}
      title={active ? t("Retirer des favoris", "Remove from favorites") : t("Ajouter aux favoris", "Add to favorites")}
      onClick={async (e) => {
        e.stopPropagation();
        if (!signedIn) {
          onSignIn?.();
          return;
        }
        setBusy(true);
        try {
          const data = await apiSend<{isFavorite:boolean}>(`/api/prompts/${promptId}/favorite`, 'POST');
          onChange?.(data.isFavorite);
        } catch {
          // apiSend displays the error; the favorite state stays unchanged.
        } finally {
          setBusy(false);
        }
      }}
      className={cn(
        "inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-all duration-150 cursor-pointer",
        active
          ? "border-brand/50 bg-brand/10 text-brand"
          : "border-line text-subtle hover:border-brand/40 hover:text-brand",
      )}
    >
      {busy ? (
        <Loader2 size={14} className="animate-spin" />
      ) : active ? (
        <BookmarkCheck size={15} />
      ) : (
        <Bookmark size={15} />
      )}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Tag chip
// ---------------------------------------------------------------------------
export function Tag({
  children,
  onClick,
  className,
}: {
  children: ReactNode;
  onClick?: () => void;
  className?: string;
}) {
  return (
    <span
      onClick={onClick}
      className={cn(
        "inline-flex items-center rounded-md bg-[var(--axly-elevated)] px-2 py-0.5 text-[11px] font-medium text-subtle",
        onClick && "cursor-pointer hover:text-brand",
        className,
      )}
    >
      {children}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Avatar with initials
// ---------------------------------------------------------------------------
export function Avatar({ name, color, size = 32 }: { name: string; color?: string; size?: number }) {
  const initials = name
    .split(/[\s.@]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full font-medium text-white"
      style={{ width: size, height: size, background: color || "#EB6739", fontSize: size * 0.4 }}
    >
      {initials}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Empty state with mascot guidance
// ---------------------------------------------------------------------------
export function EmptyState({
  variant = "empty",
  title,
  hint,
  action,
}: {
  variant?: MascotVariant;
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-line py-12 px-6 text-center">
      <AxlyMascot variant={variant} size={88} className="anim-float" />
      <p className="font-display text-base font-semibold text-ink">{title}</p>
      {hint && <p className="max-w-sm text-sm text-subtle">{hint}</p>}
      {action}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Modal shell
// ---------------------------------------------------------------------------
export function Modal({
  open,
  onClose,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 py-10"
      onClick={onClose}
    >
      <div
        className={cn(
          "w-full rounded-2xl border border-line bg-panel shadow-xl anim-fade-up",
          wide ? "max-w-4xl" : "max-w-lg",
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Relative time — follows the active language (French by default)
// ---------------------------------------------------------------------------
export function timeAgo(iso: string): string {
  return timeAgoTranslated(iso);
}

// ---------------------------------------------------------------------------
// Language toggle pill (FR / EN)
// ---------------------------------------------------------------------------
export function LangToggle() {
  const { lang, setLang } = useI18n();
  return (
    <span className="inline-flex items-center overflow-hidden rounded-full border border-line text-[11px] font-semibold">
      {(["fr", "en"] as const).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => setLang(l)}
          aria-pressed={lang === l}
          className={cn(
            "cursor-pointer px-2 py-1 uppercase transition-colors",
            lang === l ? "bg-brand text-white" : "text-subtle hover:bg-[var(--axly-elevated)] hover:text-ink",
          )}
        >
          {l}
        </button>
      ))}
    </span>
  );
}
