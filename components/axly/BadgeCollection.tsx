"use client";
import { ApiErrorNotice } from '@/components/axly/ApiErrorNotice';

import { useMemo, useState } from "react";
import { Search, Sparkles, CalendarClock, Repeat, Users, Lock, CheckCircle2, Hourglass } from "lucide-react";
import { useI18n, tBadge } from "@/lib/i18n";
import { useBadgeCatalog } from "@/lib/badge-client";
import { BADGES } from "@/lib/types";
import {
  BADGE_CATEGORIES,
  BADGE_CATEGORY_LABELS,
  RARITIES,
  RARITY_META,
  DEFAULT_DESIGN,
  type PublicBadge,
  type Rarity,
} from "@/lib/badge-rules";
import { BadgeVisual, RarityPill } from "@/components/axly/BadgeVisual";
import { AxlyMascot } from "@/components/axly/AxlyMascot";
import { Button, Card, Modal, EmptyState } from "@/components/axly/ui";
import { cn } from "@/lib/utils";

const RARITY_ORDER: Record<Rarity, number> = { common: 0, rare: 1, epic: 2, legendary: 3 };

function formatDate(iso: string | null, lang: "fr" | "en") {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString(lang === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** Small chip used on member cards and in settings. Falls back gracefully for retired badges. */
export function BadgeChip({ badgeKey }: { badgeKey: string }) {
  const { byKey } = useBadgeCatalog();
  const { lang } = useI18n();
  const b = byKey.get(badgeKey);
  const legacy = tBadge(badgeKey, lang) ?? BADGES[badgeKey] ?? null;
  const name = b?.name ?? legacy?.label;
  if (!name) return null;
  return (
    <span
      title={b?.description ?? legacy?.description}
      className="inline-flex items-center gap-1.5 rounded-full border border-line bg-[var(--axly-elevated)] py-0.5 pl-0.5 pr-2 text-[10px] font-semibold text-subtle"
    >
      <BadgeVisual design={b?.design ?? DEFAULT_DESIGN} rarity={b?.rarity ?? "common"} size={20} />
      {name}
    </span>
  );
}

function ProgressBar({ value, color }: { value: number; color?: string }) {
  return (
    <span className="block h-1.5 w-full overflow-hidden rounded-full bg-line">
      <span
        className="block h-full rounded-full transition-[width] duration-500 ease-out"
        style={{ width: `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%`, background: color ?? "var(--axly-brand)" }}
      />
    </span>
  );
}

function BadgeTile({ b, onOpen }: { b: PublicBadge; onOpen: () => void }) {
  const { t, lang } = useI18n();
  const locked = !b.earned;
  return (
    <button
      onClick={onOpen}
      className={cn(
        "group flex cursor-pointer flex-col items-center gap-2 rounded-2xl border bg-panel p-4 text-center transition-all duration-150 hover:-translate-y-0.5 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
        b.earned ? "border-line" : "border-dashed border-line",
      )}
    >
      <BadgeVisual design={b.design} rarity={b.rarity} size={68} locked={locked} />
      <span className="line-clamp-2 min-h-[2.4em] text-[13px] font-semibold leading-tight text-ink">{b.name}</span>
      <RarityPill rarity={b.rarity} lang={lang} />
      {b.earned ? (
        <span className="inline-flex items-center gap-1 text-[11px] text-[#16A34A]">
          <CheckCircle2 size={12} />
          {b.repeatable && b.earnedCount > 1 ? `×${b.earnedCount}` : formatDate(b.earnedAt, lang)}
        </span>
      ) : (
        <span className="w-full space-y-1">
          <ProgressBar value={b.progress} color={RARITY_META[b.rarity].color} />
          <span className="block truncate text-[10.5px] text-subtle tabular-nums">
            {b.progressLabel ?? t("Critères secrets", "Hidden criteria")}
          </span>
        </span>
      )}
    </button>
  );
}

export function BadgeDetailModal({ badge, onClose }: { badge: PublicBadge | null; onClose: () => void }) {
  const { t, lang } = useI18n();
  if (!badge) return null;
  return (
    <Modal open={!!badge} onClose={onClose}>
      <div className="flex flex-col items-center gap-3 p-6 text-center sm:p-8">
        <BadgeVisual design={badge.design} rarity={badge.rarity} size={112} locked={!badge.earned} className="anim-pop" />
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <RarityPill rarity={badge.rarity} lang={lang} />
          <span className="rounded-full bg-[var(--axly-elevated)] px-2 py-0.5 text-[10px] font-semibold text-subtle">
            {lang === "fr" ? BADGE_CATEGORY_LABELS[badge.category].fr : BADGE_CATEGORY_LABELS[badge.category].en}
          </span>
        </div>
        <h3 className="font-display text-xl font-bold tracking-tight text-ink">{badge.name}</h3>
        {badge.description && <p className="max-w-sm text-sm text-subtle">{badge.description}</p>}

        <div className="w-full max-w-sm rounded-xl border border-line bg-page p-3 text-left">
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-subtle">{t("Comment l'obtenir", "How to earn it")}</p>
          <ul className="space-y-1">
            {badge.criteria.map((c, i) => (
              <li key={i} className="flex gap-2 text-[13px] text-ink">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" /> {c}
              </li>
            ))}
          </ul>
          {!badge.earned && (
            <div className="mt-3 space-y-1">
              <ProgressBar value={badge.progress} color={RARITY_META[badge.rarity].color} />
              <p className="text-[12px] text-subtle tabular-nums">
                {badge.progressLabel} · {Math.round(badge.progress * 100)} %
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-[12px] text-subtle">
          <span className="inline-flex items-center gap-1">
            <Users size={12} /> {t(`${Math.round(badge.ownership * 100)} % des membres l'ont`, `${Math.round(badge.ownership * 100)}% of members have it`)}
          </span>
          {badge.repeatable && (
            <span className="inline-flex items-center gap-1">
              <Repeat size={12} /> {badge.repeatPeriod === "weekly" ? t("Chaque semaine", "Every week") : t("Chaque mois", "Every month")}
            </span>
          )}
          {badge.temporary && (
            <span className="inline-flex items-center gap-1">
              <Hourglass size={12} /> {t("Temporaire : retiré si les critères ne sont plus remplis", "Temporary: removed if criteria stop being met")}
            </span>
          )}
          {badge.endsAt && (
            <span className="inline-flex items-center gap-1">
              <CalendarClock size={12} /> {t("Jusqu'au", "Until")} {formatDate(badge.endsAt, lang)}
            </span>
          )}
        </div>
        {badge.earned && (
          <p className="text-[12px] font-semibold text-[#16A34A]">
            {t("Obtenu le", "Earned on")} {formatDate(badge.earnedAt, lang)}
            {badge.earnedCount > 1 && ` · ×${badge.earnedCount}`}
          </p>
        )}
        <Button className="mt-1" variant="outline" onClick={onClose}>
          {t("Fermer", "Close")}
        </Button>
      </div>
    </Modal>
  );
}

/** Celebration shown when a badge is earned during the session. */
export function BadgeCelebration({ badge, onClose, onSeeAll }: { badge: PublicBadge | null; onClose: () => void; onSeeAll: () => void }) {
  const { t, lang } = useI18n();
  if (!badge) return null;
  return (
    <Modal open={!!badge} onClose={onClose}>
      <div className="relative flex flex-col items-center gap-3 overflow-hidden p-8 text-center">
        <span className="pointer-events-none absolute inset-x-0 top-0 h-40 axly-hero-bg" aria-hidden />
        <div className="relative flex items-end gap-2">
          <AxlyMascot variant="celebrate" size={96} className="anim-float" />
          <BadgeVisual design={badge.design} rarity={badge.rarity} size={104} className="anim-pop" />
        </div>
        <p className="relative text-[11px] font-bold uppercase tracking-[0.14em] text-brand">{t("Nouveau badge débloqué", "New badge unlocked")}</p>
        <h3 className="relative font-display text-2xl font-bold tracking-tight text-ink">{badge.name}</h3>
        <RarityPill rarity={badge.rarity} lang={lang} />
        <p className="max-w-sm text-sm text-subtle">{badge.message || badge.description}</p>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <Button variant="outline" onClick={onClose}>
            {t("Continuer", "Continue")}
          </Button>
          <Button onClick={onSeeAll}>
            <Sparkles size={14} /> {t("Voir ma collection", "See my collection")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

type Filter = "all" | "earned" | "available" | "locked";

export function BadgeCollectionView({ signedIn, onSignIn }: { signedIn: boolean; onSignIn: () => void }) {
  const { t, lang } = useI18n();
  const { badges, loading, error, retry } = useBadgeCatalog();
  const [filter, setFilter] = useState<Filter>("all");
  const [rarity, setRarity] = useState<Rarity | "all">("all");
  const [category, setCategory] = useState<string>("all");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<PublicBadge | null>(null);

  const list = badges ?? [];
  const earned = list.filter((b) => b.earned);
  const almost = list
    .filter((b) => !b.earned && b.status === "active" && b.progress >= 0.6)
    .sort((a, b) => b.progress - a.progress)
    .slice(0, 4);

  const filtered = useMemo(() => {
    const now = Date.now();
    return list
      .filter((b) => {
        const notStarted = b.startsAt && new Date(b.startsAt).getTime() > now;
        if (filter === "earned" && !b.earned) return false;
        if (filter === "available" && (b.earned || notStarted || b.status !== "active")) return false;
        if (filter === "locked" && (b.earned || !(b.progress === 0 || notStarted))) return false;
        if (rarity !== "all" && b.rarity !== rarity) return false;
        if (category !== "all" && b.category !== category) return false;
        if (q.trim() && !`${b.name} ${b.description}`.toLowerCase().includes(q.trim().toLowerCase())) return false;
        return true;
      })
      .sort((a, b) => Number(b.earned) - Number(a.earned) || RARITY_ORDER[a.rarity] - RARITY_ORDER[b.rarity] || b.progress - a.progress);
  }, [list, filter, rarity, category, q]);

  if (!signedIn) {
    return (
      <EmptyState
        variant="sleep"
        title={t("Connectez-vous pour voir vos badges", "Sign in to see your badges")}
        hint={t("Chaque contribution vous rapproche d'un nouveau badge.", "Every contribution brings you closer to a new badge.")}
        action={<Button onClick={onSignIn}>{t("Se connecter", "Sign in")}</Button>}
      />
    );
  }

  const pct = list.length ? Math.round((earned.length / list.length) * 100) : 0;
  if(error)return <ApiErrorNotice message={error} onRetry={retry}/>;

  return (
    <div className="space-y-6">
      {/* header */}
      <div className="flex flex-col gap-4 rounded-2xl border border-line bg-panel p-5 sm:flex-row sm:items-center">
        <AxlyMascot variant={earned.length ? "proud" : "curious"} size={72} className="shrink-0" />
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-xl font-bold tracking-tight text-ink">{t("Mes badges", "My badges")}</h1>
          <p className="text-sm text-subtle">
            {t(
              `${earned.length} badge${earned.length > 1 ? "s" : ""} obtenu${earned.length > 1 ? "s" : ""} sur ${list.length} — chaque badge récompense une vraie contribution.`,
              `${earned.length} of ${list.length} badges earned — each one rewards a real contribution.`,
            )}
          </p>
          <div className="mt-2 max-w-sm">
            <ProgressBar value={pct / 100} />
          </div>
        </div>
        {earned.length > 0 && (
          <div className="flex -space-x-2">
            {earned.slice(0, 5).map((b) => (
              <BadgeVisual key={b.id} design={b.design} rarity={b.rarity} size={40} title={b.name} />
            ))}
          </div>
        )}
      </div>

      {/* almost unlocked */}
      {almost.length > 0 && (
        <section>
          <h2 className="mb-3 flex items-center gap-2 font-display text-base font-semibold text-ink">
            <Hourglass size={16} className="text-brand" /> {t("Presque débloqués", "Almost unlocked")}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {almost.map((b) => (
              <button
                key={b.id}
                onClick={() => setOpen(b)}
                className="flex cursor-pointer items-center gap-3 rounded-xl border border-line bg-panel p-3 text-left transition-colors hover:border-brand/40"
              >
                <BadgeVisual design={b.design} rarity={b.rarity} size={48} locked />
                <span className="min-w-0 flex-1 space-y-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-[13px] font-semibold text-ink">{b.name}</span>
                    <span className="ml-auto text-[12px] font-semibold text-brand tabular-nums">{Math.round(b.progress * 100)} %</span>
                  </span>
                  <ProgressBar value={b.progress} color={RARITY_META[b.rarity].color} />
                  <span className="block truncate text-[11.5px] text-subtle tabular-nums">
                    {b.name} — {b.progressLabel}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* collection */}
      <section>
        <div className="mb-3 flex flex-col gap-3 md:flex-row md:items-center">
          <h2 className="font-display text-base font-semibold text-ink">{t("La collection", "The collection")}</h2>
          <div className="flex gap-1 overflow-x-auto md:ml-4">
            {(
              [
                ["all", t("Tous", "All")],
                ["earned", t("Obtenus", "Earned")],
                ["available", t("Disponibles", "Available")],
                ["locked", t("Verrouillés", "Locked")],
              ] as [Filter, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setFilter(k)}
                className={cn(
                  "shrink-0 cursor-pointer rounded-full px-3 py-1 text-[12px] font-semibold transition-colors",
                  filter === k ? "bg-brand text-white" : "text-subtle hover:bg-[var(--axly-elevated)] hover:text-ink",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 md:ml-auto">
            <label className="relative">
              <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-subtle" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t("Rechercher", "Search")}
                className="h-9 w-40 rounded-md border border-line bg-panel pl-8 pr-2 text-[13px] text-ink outline-none focus:border-brand"
              />
            </label>
            <select
              value={rarity}
              onChange={(e) => setRarity(e.target.value as Rarity | "all")}
              className="h-9 cursor-pointer rounded-md border border-line bg-panel px-2 text-[13px] text-ink outline-none focus:border-brand"
              aria-label={t("Rareté", "Rarity")}
            >
              <option value="all">{t("Toutes raretés", "All rarities")}</option>
              {RARITIES.map((r) => (
                <option key={r} value={r}>
                  {lang === "fr" ? RARITY_META[r].fr : RARITY_META[r].en}
                </option>
              ))}
            </select>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-9 cursor-pointer rounded-md border border-line bg-panel px-2 text-[13px] text-ink outline-none focus:border-brand"
              aria-label={t("Catégorie", "Category")}
            >
              <option value="all">{t("Toutes catégories", "All categories")}</option>
              {BADGE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {lang === "fr" ? BADGE_CATEGORY_LABELS[c].fr : BADGE_CATEGORY_LABELS[c].en}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading && !badges ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-48 animate-pulse rounded-2xl border border-line bg-panel" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            variant="curious"
            title={t("Aucun badge ici", "No badges here")}
            hint={t("Essayez un autre filtre.", "Try another filter.")}
            action={
              <Button variant="outline" onClick={() => { setFilter("all"); setRarity("all"); setCategory("all"); setQ(""); }}>
                {t("Tout afficher", "Show all")}
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {filtered.map((b) => (
              <BadgeTile key={b.id} b={b} onOpen={() => setOpen(b)} />
            ))}
          </div>
        )}
        <p className="mt-3 flex items-center gap-1.5 text-[11.5px] text-subtle">
          <Lock size={11} /> {t("Les badges verrouillés montrent votre progression réelle, mise à jour à chaque contribution.", "Locked badges show your real progress, updated with every contribution.")}
        </p>
      </section>

      <BadgeDetailModal badge={open} onClose={() => setOpen(null)} />
    </div>
  );
}
