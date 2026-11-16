"use client";

import { useMemo, useState } from "react";
import {
  Award, BarChart3, CircleSlash, Copy, Flag, Gift, Loader2, Pause, Pencil, Play, Plus, RefreshCw, Search, Archive, Trash2, Trophy, Users, Hourglass,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useApi, apiSend } from "@/lib/client";
import { cn } from "@/lib/utils";
import { invalidateBadges } from "@/lib/badge-client";
import {
  BADGE_STATUSES,
  RARITIES,
  RARITY_META,
  type BadgeDesign,
  type BadgeStatus,
  type Rarity,
  type StudioBadge,
  type StudioChallenge,
} from "@/lib/badge-rules";
import type { Category } from "@/lib/types";
import { BadgeVisual, RarityPill } from "@/components/axly/BadgeVisual";
import { AxlyMascot } from "@/components/axly/AxlyMascot";
import { Button, Card, EmptyState } from "@/components/axly/ui";
import { BadgeEditor } from "@/components/axly/studio/BadgeEditor";
import { AssignmentsPanel } from "@/components/axly/studio/AssignmentsPanel";
import { ChallengesPanel } from "@/components/axly/studio/ChallengesPanel";
import { ACTION_LABELS, ErrorNote, StatusPill, fmtDate, inputCls, selectCls } from "@/components/axly/studio/shared";

type Tab = "dashboard" | "badges" | "editor" | "assignments" | "challenges";

interface MiniBadge {
  id: string;
  name: string;
  holders: number;
  rarity: Rarity;
  design: BadgeDesign;
}
interface Dashboard {
  totals: { badges: number; active: number; drafts: number; awards: number; awards30d: number; members: number };
  mostEarned: MiniBadge[];
  rarest: MiniBadge[];
  neverAwarded: MiniBadge[];
  close: Array<{ badgeId: string; badgeName: string; email: string; name: string; progress: number; label: string | null }>;
  history: Array<{ id: string; badgeName: string; userName: string; action: string; actor: string | null; createdAt: string | null }>;
  lastRecompute: string | null;
}

export function StudioView({ categories }: { categories: Category[] }) {
  const { t, lang } = useI18n();
  const [tab, setTab] = useState<Tab>("dashboard");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [assignBadgeId, setAssignBadgeId] = useState<string | null>(null);

  const badgesApi = useApi<{ badges: StudioBadge[] }>("/api/studio/badges");
  const challengesApi = useApi<{ challenges: StudioChallenge[] }>("/api/studio/challenges");
  const dashApi = useApi<Dashboard>(tab === "dashboard" ? "/api/studio/dashboard" : null, [tab]);
  const badges = useMemo(() => badgesApi.data?.badges ?? [], [badgesApi.data]);
  const challenges = useMemo(() => challengesApi.data?.challenges ?? [], [challengesApi.data]);

  const categoryOptions = useMemo(() => categories.map((c) => ({ id: c.id, label: c.name })), [categories]);
  const challengeOptions = useMemo(() => challenges.map((c) => ({ id: c.id, label: c.title })), [challenges]);

  const openEditor = (id: string | null) => {
    setEditingId(id);
    setTab("editor");
  };

  const TABS: Array<{ key: Tab; fr: string; en: string; icon: React.ElementType }> = [
    { key: "dashboard", fr: "Tableau de bord", en: "Dashboard", icon: BarChart3 },
    { key: "badges", fr: "Badges", en: "Badges", icon: Award },
    { key: "editor", fr: "Éditeur", en: "Editor", icon: Pencil },
    { key: "assignments", fr: "Attributions", en: "Awards", icon: Gift },
    { key: "challenges", fr: "Défis", en: "Challenges", icon: Flag },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink md:text-[28px]">Badge Studio</h1>
          <p className="mt-1 text-[13.5px] text-subtle">
            {t("Créez, testez et pilotez les badges de la communauté — sans code.", "Create, test and run community badges — no code.")}
          </p>
        </div>
        <Button size="sm" onClick={() => openEditor(null)}>
          <Plus size={14} /> {t("Nouveau badge", "New badge")}
        </Button>
      </div>

      <div className="-mx-1 overflow-x-auto border-b border-line">
        <div className="flex min-w-max gap-1 px-1" role="tablist">
          {TABS.map((tb) => {
            const Icon = tb.icon;
            const active = tab === tb.key;
            return (
              <button
                key={tb.key}
                role="tab"
                aria-selected={active}
                onClick={() => (tb.key === "editor" && !active ? openEditor(editingId) : setTab(tb.key))}
                className={cn(
                  "-mb-px inline-flex cursor-pointer items-center gap-1.5 border-b-2 px-3 py-2.5 text-[13px] font-semibold transition-colors",
                  active ? "border-brand text-brand" : "border-transparent text-subtle hover:text-ink",
                )}
              >
                <Icon size={15} /> {lang === "fr" ? tb.fr : tb.en}
              </button>
            );
          })}
        </div>
      </div>

      {tab === "dashboard" && (
        <DashboardTab
          data={dashApi.data}
          loading={dashApi.loading}
          onOpen={openEditor}
          onRecomputed={() => {
            dashApi.reload();
            badgesApi.reload();
            invalidateBadges();
          }}
        />
      )}
      {tab === "badges" && (
        <BadgesTab
          badges={badges}
          loading={badgesApi.loading}
          onOpen={openEditor}
          onAssign={(id) => {
            setAssignBadgeId(id);
            setTab("assignments");
          }}
          onChanged={() => {
            badgesApi.reload();
            invalidateBadges();
          }}
        />
      )}
      {tab === "editor" && (
        <BadgeEditor
          badgeId={editingId}
          categories={categoryOptions}
          challenges={challengeOptions}
          onBack={() => setTab("badges")}
          onSaved={(b) => {
            setEditingId(b.id);
            badgesApi.reload();
            invalidateBadges();
          }}
        />
      )}
      {tab === "assignments" && <AssignmentsPanel badges={badges} initialBadgeId={assignBadgeId} onChanged={() => badgesApi.reload()} />}
      {tab === "challenges" && (
        <ChallengesPanel challenges={challenges} categories={categoryOptions} loading={challengesApi.loading} onChanged={() => challengesApi.reload()} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------
function DashboardTab({
  data,
  loading,
  onOpen,
  onRecomputed,
}: {
  data: Dashboard | null;
  loading: boolean;
  onOpen: (id: string) => void;
  onRecomputed: () => void;
}) {
  const { t, lang } = useI18n();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const recompute = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await apiSend<{ awarded: number; members: number }>("/api/studio/recompute", "POST", {});
      setMsg(t(`Recalcul terminé : ${r.awarded} nouvelle(s) attribution(s) sur ${r.members} membre(s).`, `Recompute done: ${r.awarded} new award(s) across ${r.members} member(s).`));
      onRecomputed();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : t("Échec du recalcul.", "Recompute failed."));
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="flex justify-center py-16 text-subtle">
        <Loader2 className="animate-spin" size={20} />
      </div>
    );
  }
  if (!data) return <ErrorNote>{t("Impossible de charger le tableau de bord.", "Could not load the dashboard.")}</ErrorNote>;

  const stats = [
    { label: t("Badges actifs", "Active badges"), value: data.totals.active, sub: t(`${data.totals.drafts} brouillon(s)`, `${data.totals.drafts} draft(s)`), icon: Award },
    { label: t("Attributions", "Awards"), value: data.totals.awards, sub: t(`${data.totals.awards30d} sur 30 jours`, `${data.totals.awards30d} in 30 days`), icon: Gift },
    { label: t("Membres", "Members"), value: data.totals.members, sub: t("hors comptes démo", "excluding demo accounts"), icon: Users },
    { label: t("Jamais attribués", "Never awarded"), value: data.neverAwarded.length, sub: t("badges actifs", "active badges"), icon: CircleSlash },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label} className="p-4">
            <div className="flex items-center justify-between text-subtle">
              <span className="text-[12px] font-semibold">{s.label}</span>
              <s.icon size={16} />
            </div>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums text-ink">{s.value}</p>
            <p className="text-[11.5px] text-subtle">{s.sub}</p>
          </Card>
        ))}
      </div>

      <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-semibold text-ink">{t("Recalculer tous les badges", "Recompute all badges")}</p>
          <p className="text-[12px] text-subtle">
            {t("Évalue chaque membre sur chaque badge actif. Automatique toutes les 6 h.", "Evaluates every member against every active badge. Runs automatically every 6 h.")}{" "}
            {data.lastRecompute && t(`Dernier passage : ${fmtDate(data.lastRecompute, lang, true)}.`, `Last run: ${fmtDate(data.lastRecompute, lang, true)}.`)}
          </p>
          {msg && <p className="mt-1 text-[12px] font-medium text-brand">{msg}</p>}
        </div>
        <Button size="sm" variant="outline" onClick={recompute} disabled={busy}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} {t("Recalculer", "Recompute")}
        </Button>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <BadgeRank title={t("Les plus obtenus", "Most earned")} icon={Trophy} items={data.mostEarned} onOpen={onOpen} empty={t("Aucune attribution.", "No awards yet.")} />
        <BadgeRank title={t("Les plus rares", "Rarest")} icon={Award} items={data.rarest} onOpen={onOpen} empty={t("—", "—")} />
        <BadgeRank
          title={t("Jamais attribués", "Never awarded")}
          icon={CircleSlash}
          items={data.neverAwarded}
          onOpen={onOpen}
          empty={t("Tous les badges actifs ont trouvé preneur.", "Every active badge has a holder.")}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h3 className="mb-2 flex items-center gap-2 font-display text-[15px] font-semibold text-ink">
            <Hourglass size={15} className="text-brand" /> {t("Proches de la récompense", "Close to the reward")}
          </h3>
          {data.close.length === 0 ? (
            <p className="text-[12.5px] text-subtle">{t("Personne n'est à plus de 60 % d'un badge pour l'instant.", "Nobody is above 60% of a badge yet.")}</p>
          ) : (
            <ul className="space-y-2.5">
              {data.close.map((c) => (
                <li key={`${c.badgeId}-${c.email}`} className="text-[12.5px]">
                  <div className="flex justify-between gap-2">
                    <span className="truncate text-ink">
                      <span className="font-medium">{c.name}</span> <span className="text-subtle">→ {c.badgeName}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-subtle">{c.label ?? `${Math.round(c.progress * 100)} %`}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
                    <div className="h-full rounded-full bg-brand" style={{ width: `${Math.round(c.progress * 100)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="p-4">
          <h3 className="mb-2 font-display text-[15px] font-semibold text-ink">{t("Activité récente", "Recent activity")}</h3>
          {data.history.length === 0 ? (
            <p className="text-[12.5px] text-subtle">{t("Rien pour l'instant.", "Nothing yet.")}</p>
          ) : (
            <ul className="divide-y divide-line">
              {data.history.map((h) => (
                <li key={h.id} className="flex flex-wrap items-baseline gap-x-1.5 py-1.5 text-[12.5px]">
                  <span className="font-medium text-ink">{h.userName}</span>
                  <span className="text-subtle">{(lang === "fr" ? ACTION_LABELS[h.action]?.fr : ACTION_LABELS[h.action]?.en) ?? h.action}</span>
                  <span className="text-ink">{h.badgeName}</span>
                  <span className="ml-auto text-[11px] text-subtle">{fmtDate(h.createdAt, lang, true)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function BadgeRank({
  title,
  icon: Icon,
  items,
  onOpen,
  empty,
}: {
  title: string;
  icon: React.ElementType;
  items: MiniBadge[];
  onOpen: (id: string) => void;
  empty: string;
}) {
  const { t } = useI18n();
  return (
    <Card className="p-4">
      <h3 className="mb-2 flex items-center gap-2 font-display text-[15px] font-semibold text-ink">
        <Icon size={15} className="text-brand" /> {title}
      </h3>
      {items.length === 0 ? (
        <p className="text-[12.5px] text-subtle">{empty}</p>
      ) : (
        <ul className="space-y-1">
          {items.map((b) => (
            <li key={b.id}>
              <button type="button" onClick={() => onOpen(b.id)} className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg p-1.5 text-left hover:bg-page">
                <BadgeVisual design={b.design} rarity={b.rarity} size={30} />
                <span className="min-w-0 flex-1 truncate text-[13px] text-ink">{b.name}</span>
                <span className="shrink-0 text-[12px] tabular-nums text-subtle">
                  {b.holders} {t("membre(s)", "member(s)")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Badges list
// ---------------------------------------------------------------------------
function BadgesTab({
  badges,
  loading,
  onOpen,
  onAssign,
  onChanged,
}: {
  badges: StudioBadge[];
  loading: boolean;
  onOpen: (id: string | null) => void;
  onAssign: (id: string) => void;
  onChanged: () => void;
}) {
  const { t, lang } = useI18n();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<BadgeStatus | "">("");
  const [rarity, setRarity] = useState<Rarity | "">("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const list = badges.filter((b) => {
    if (status && b.status !== status) return false;
    if (rarity && b.rarity !== rarity) return false;
    const s = q.trim().toLowerCase();
    if (s && !`${b.name} ${b.nameEn} ${b.description}`.toLowerCase().includes(s)) return false;
    return true;
  });

  const run = async (b: StudioBadge, fn: () => Promise<string | null>) => {
    setBusy(b.id);
    setError(null);
    setNotice(null);
    try {
      const n = await fn();
      if (n) setNotice(n);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Échec.", "Failed."));
    } finally {
      setBusy(null);
    }
  };

  const setStatusOf = (b: StudioBadge, s: BadgeStatus) =>
    run(b, async () => {
      const r = await apiSend<{ awarded: number }>(`/api/studio/badges/${b.id}/status`, "POST", { status: s });
      return s === "active" ? t(`« ${b.name} » est actif — ${r.awarded ?? 0} membre(s) l'ont reçu.`, `"${b.name}" is active — ${r.awarded ?? 0} member(s) received it.`) : null;
    });

  return (
    <div className="space-y-4">
      <Card className="p-3">
        <div className="flex flex-col gap-2 md:flex-row">
          <div className="relative md:flex-1">
            <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-subtle" />
            <input className={cn(inputCls, "pl-8")} placeholder={t("Rechercher un badge…", "Search a badge…")} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <select className={cn(selectCls, "md:w-44")} value={status} onChange={(e) => setStatus(e.target.value as BadgeStatus | "")} aria-label={t("Statut", "Status")}>
            <option value="">{t("Tous les statuts", "All statuses")}</option>
            {BADGE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {lang === "fr" ? { draft: "Brouillon", active: "Actif", suspended: "Suspendu", archived: "Archivé" }[s] : s}
              </option>
            ))}
          </select>
          <select className={cn(selectCls, "md:w-44")} value={rarity} onChange={(e) => setRarity(e.target.value as Rarity | "")} aria-label={t("Rareté", "Rarity")}>
            <option value="">{t("Toutes les raretés", "All rarities")}</option>
            {RARITIES.map((r) => (
              <option key={r} value={r}>
                {lang === "fr" ? RARITY_META[r].fr : RARITY_META[r].en}
              </option>
            ))}
          </select>
        </div>
      </Card>
      {error && <ErrorNote>{error}</ErrorNote>}
      {notice && <p className="rounded-lg border border-[#16A34A]/30 bg-[#16A34A]/10 px-3 py-2 text-[12.5px] text-[#16A34A]">{notice}</p>}

      {loading && badges.length === 0 ? (
        <div className="flex justify-center py-16 text-subtle">
          <Loader2 className="animate-spin" size={20} />
        </div>
      ) : list.length === 0 ? (
        <EmptyState
          variant="curious"
          title={t("Aucun badge ne correspond", "No badge matches")}
          hint={t("Modifiez les filtres ou créez un nouveau badge.", "Change the filters or create a new badge.")}
          action={
            <Button size="sm" onClick={() => onOpen(null)}>
              <Plus size={14} /> {t("Nouveau badge", "New badge")}
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.map((b) => (
            <Card key={b.id} className="flex flex-col gap-3 p-4 hover:shadow-sm">
              <div className="flex items-start gap-3">
                <BadgeVisual design={b.design} rarity={b.rarity} size={52} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-[15px] font-semibold text-ink">{lang === "en" && b.nameEn ? b.nameEn : b.name}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <StatusPill status={b.status} lang={lang} />
                    <RarityPill rarity={b.rarity} lang={lang} />
                  </div>
                </div>
              </div>
              <ul className="space-y-0.5 text-[12px] leading-snug text-subtle">
                {b.criteria.slice(0, 3).map((c, i) => (
                  <li key={i} className="line-clamp-2">• {c}</li>
                ))}
              </ul>
              <p className="text-[11.5px] text-subtle">
                <span className="font-semibold tabular-nums text-ink">{b.holders}</span> {t("détenteur(s)", "holder(s)")} · v{b.ruleVersion}
                {b.lastAwardedAt && <> · {t("dernier", "last")} {fmtDate(b.lastAwardedAt, lang)}</>}
              </p>
              <div className="mt-auto flex flex-wrap gap-1 border-t border-line pt-2">
                <Button variant="ghost" size="sm" onClick={() => onOpen(b.id)}>
                  <Pencil size={13} /> {t("Modifier", "Edit")}
                </Button>
                {(b.status === "draft" || b.status === "suspended") && (
                  <Button variant="ghost" size="sm" disabled={busy === b.id} onClick={() => setStatusOf(b, "active")} className="text-[#16A34A] hover:text-[#16A34A]">
                    <Play size={13} /> {t("Activer", "Activate")}
                  </Button>
                )}
                {b.status === "active" && (
                  <Button variant="ghost" size="sm" disabled={busy === b.id} onClick={() => setStatusOf(b, "suspended")}>
                    <Pause size={13} /> {t("Suspendre", "Suspend")}
                  </Button>
                )}
                {b.status !== "archived" && b.status !== "draft" && (
                  <Button variant="ghost" size="sm" disabled={busy === b.id} onClick={() => setStatusOf(b, "archived")}>
                    <Archive size={13} /> {t("Archiver", "Archive")}
                  </Button>
                )}
                {b.status === "archived" && (
                  <Button variant="ghost" size="sm" disabled={busy === b.id} onClick={() => setStatusOf(b, "suspended")}>
                    <Pause size={13} /> {t("Désarchiver", "Unarchive")}
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy === b.id}
                  onClick={() =>
                    run(b, async () => {
                      await apiSend(`/api/studio/badges/${b.id}/duplicate`, "POST");
                      return t(`Copie de « ${b.name} » créée en brouillon.`, `Copy of "${b.name}" created as a draft.`);
                    })
                  }
                >
                  <Copy size={13} /> {t("Dupliquer", "Duplicate")}
                </Button>
                {b.status !== "draft" && (
                  <Button variant="ghost" size="sm" onClick={() => onAssign(b.id)}>
                    <Gift size={13} /> {t("Attributions", "Awards")}
                  </Button>
                )}
                {b.status === "draft" && b.awards === 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy === b.id}
                    className="hover:text-[#DC2626]"
                    onClick={() => {
                      if (!window.confirm(t(`Supprimer le brouillon « ${b.name} » ?`, `Delete draft "${b.name}"?`))) return;
                      run(b, async () => {
                        await apiSend(`/api/studio/badges/${b.id}`, "DELETE");
                        return null;
                      });
                    }}
                  >
                    <Trash2 size={13} /> {t("Supprimer", "Delete")}
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
      {badges.length > 0 && (
        <div className="flex items-center gap-3 rounded-2xl border border-dashed border-line p-4">
          <AxlyMascot variant="spark" size={44} />
          <p className="text-[12.5px] text-subtle">
            {t(
              "Astuce : créez en brouillon, testez avec « Simuler », puis activez. L'activation attribue immédiatement le badge aux membres déjà éligibles.",
              "Tip: create as a draft, test with Simulate, then activate. Activation immediately awards the badge to members who already qualify.",
            )}
          </p>
        </div>
      )}
    </div>
  );
}
