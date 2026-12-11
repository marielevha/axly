"use client";
import { ApiErrorNotice } from "@/components/axly/ApiErrorNotice";

import {
  Rocket, Sparkles, Star, Users, Copy, MessageSquare, TrendingUp, ChevronRight,
  Flame, Gem, FlaskConical, Sun, CheckCircle2, Circle, ArrowRight,
} from "lucide-react";
import { useApi } from "@/lib/client";
import { useI18n, tActivity } from "@/lib/i18n";
import type { Kpis, Prompt, Category, ActivityItem, Me } from "@/lib/types";
import { AxlyMascot } from "@/components/axly/AxlyMascot";
import { PromptCard } from "@/components/axly/PromptCard";
import { Podium } from "@/components/axly/Podium";
import { PromptRoulette } from "@/components/axly/PromptRoulette";
import { Card, Button, Avatar, Tag, timeAgo, EmptyState } from "@/components/axly/ui";
import { cn } from "@/lib/utils";

interface StatsPayload {
  kpis: Kpis;
  top3: { rank: number; prompt: Prompt }[];
  trending: Prompt[];
  recent: Prompt[];
  recommended: Prompt[];
  categories: Category[];
  promptOfDay: Prompt | null;
  activity: ActivityItem[];
}

const ACTIVITY_ICON: Record<string, { icon: React.ElementType; color: string }> = {
  publish: { icon: Rocket, color: "#EB6739" },
  review: { icon: Star, color: "#F4C430" },
  comment: { icon: MessageSquare, color: "#38BDF8" },
  copy: { icon: Copy, color: "#2DD4BF" },
  favorite: { icon: Sparkles, color: "#F472B6" },
  collection: { icon: Flame, color: "#A78BFA" },
  badge: { icon: Sparkles, color: "#F4C430" },
  top3: { icon: TrendingUp, color: "#EB6739" },
};

/* Pastel tints for the "Find Your Magic" category cards */
const CATEGORY_TINTS = [
  { bg: "bg-[#FED7AA]/45", ring: "hover:border-[#EB6739]/50" },
  { bg: "bg-[#BAE6FD]/45", ring: "hover:border-[#38BDF8]/60" },
  { bg: "bg-[#A7F3D0]/45", ring: "hover:border-[#2DD4BF]/60" },
  { bg: "bg-[#E9D5FF]/45", ring: "hover:border-[#A78BFA]/60" },
  { bg: "bg-[#FEF3C7]/60", ring: "hover:border-[#F4C430]/70" },
  { bg: "bg-[#FBCFE8]/45", ring: "hover:border-[#F472B6]/60" },
];

export function DashboardView({
  onOpenPrompt,
  onNavigate,
  onCreate,
  me,
  signedIn,
  onSignIn,
}: {
  onOpenPrompt: (id: string) => void;
  onNavigate: (view: string, categorySlug?: string) => void;
  onCreate: () => void;
  me: Me | null;
  signedIn: boolean;
  onSignIn: () => void;
}) {
  const { data, loading, error: loadError, reload: retryLoad } = useApi<StatsPayload>("/api/stats");
  const { t } = useI18n();

  const published = me?.stats?.published ?? 0;
  const badges = me?.badges ?? [];

  if (loadError) return <ApiErrorNotice message={loadError} onRetry={retryLoad} />;

  return (
    <div className="space-y-10">
      {/* ============================== 1. HERO ============================== */}
      <section className="axly-hero-bg relative overflow-hidden rounded-3xl border border-line bg-panel">
        {/* playful stickers */}
        <div className="pointer-events-none absolute left-[6%] top-8 hidden rotate-[-8deg] rounded-lg bg-peach/70 px-2.5 py-1 font-display text-[12px] font-bold text-night anim-float md:block" aria-hidden="true">
          {t("ça copie fort ici !", "copiers at work!")}
        </div>
        <div className="pointer-events-none absolute bottom-10 left-[42%] hidden rotate-[6deg] rounded-full bg-[#F4C430]/80 px-2.5 py-1 text-[12px] font-bold text-night anim-wiggle md:block" aria-hidden="true">
          ★ {t("pépites", "gems")}
        </div>
        <Sparkles size={20} className="pointer-events-none absolute right-[16%] top-10 hidden text-brand/60 md:block" aria-hidden="true" />

        <div className="relative grid gap-6 p-6 md:grid-cols-[1.2fr_auto] md:items-center md:p-10">
          <div>
            <p className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-brand/30 bg-brand/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-brand">
              <FlaskConical size={12} /> {t("The Prompt Playground", "The Prompt Playground")}
            </p>
            <h1 className="font-display text-3xl font-bold leading-[1.1] tracking-tight text-ink md:text-5xl">
              {t("Balance ton meilleur prompt !", "Drop your best prompt!")}
            </h1>
            <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-subtle">
              {t(
                "Axly, l'axolotl du labo, garde le playground vivant : déniche des pépites, fais-les noter par la communauté et grimpe sur le podium.",
                "Axly, the lab's axolotl, keeps the playground alive: unearth gems, get the community to rate them and climb the podium.",
              )}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button size="lg" onClick={() => onNavigate("explore")}>
                <Gem size={17} /> {t("Explorer le playground", "Explore the playground")}
              </Button>
              {signedIn ? (
                <Button size="lg" variant="outline" onClick={onCreate}>
                  <Rocket size={16} /> {t("Publier une pépite", "Publish a gem")}
                </Button>
              ) : (
                <Button size="lg" variant="outline" onClick={onSignIn}>
                  {t("Rejoindre le club", "Join the club")}
                </Button>
              )}
            </div>
          </div>
          <div className="relative mx-auto">
            <div className="axly-blob absolute inset-0 -z-0 scale-125 bg-peach/60 anim-halo" aria-hidden="true" />
            <AxlyMascot variant="happy" size={170} className="relative anim-float hidden sm:block" />
          </div>
        </div>
      </section>

      {/* =========================== 2. HALL OF FAME =========================== */}
      <section>
        <SectionHeader
          title={t("Hall of Fame", "Hall of Fame")}
          hint={t("Le podium du playground — couronné par de vraies notes, pas par des copains.", "The playground podium — crowned by real reviews, not pals.")}
          actionLabel={t("Tout le classement", "Full leaderboard")}
          onAction={() => onNavigate("leaderboard")}
        />
        {!loading && data ? (
          <Podium top={data.top3} onOpen={onOpenPrompt} />
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-52 animate-pulse rounded-2xl border border-line bg-panel" />
            ))}
          </div>
        )}
      </section>

      {/* ========================== 3. FIND YOUR MAGIC ========================== */}
      <section>
        <SectionHeader
          title={t("Find Your Magic", "Find Your Magic")}
          hint={t("Chaque catégorie a son parfum — trouvez le vôtre.", "Every category has its own flavor — find yours.")}
        />
        {(data?.categories ?? []).length === 0 && !loading ? (
          <EmptyState
            variant="curious"
            title={t("Oups, aucune catégorie ici… pour l'instant !", "Oops, no categories here… yet!")}
            hint={t("Les catégories arrivent dès que le playground ouvre.", "Categories arrive as soon as the playground opens.")}
          />
        ) : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
            {(data?.categories ?? []).slice(0, 8).map((c, i) => {
              const tint = CATEGORY_TINTS[i % CATEGORY_TINTS.length];
              return (
                <button
                  key={c.id}
                  onClick={() => onNavigate("explore", c.slug)}
                  className={cn(
                    "group flex cursor-pointer flex-col items-start gap-2 rounded-2xl border border-line p-4 text-left transition-all duration-200 hover:-translate-y-1",
                    tint.bg,
                    tint.ring,
                    i % 2 === 0 ? "md:rotate-[-0.6deg]" : "md:rotate-[0.6deg]",
                    "md:hover:rotate-0",
                  )}
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-panel shadow-chunky-sm">
                    <FlaskConical size={15} className="text-brand" />
                  </span>
                  <span className="font-display text-[14px] font-bold leading-snug text-ink group-hover:text-brand">
                    {c.name}
                  </span>
                  <span className="text-[11.5px] font-medium text-subtle tabular-nums">
                    {c.promptCount} {c.promptCount > 1 ? t("prompts", "prompts") : t("prompt", "prompt")}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* ====================== 4. ROULETTE + PROMPT DU JOUR ====================== */}
      <section className="grid gap-5 lg:grid-cols-[1.1fr_1fr]">
        <PromptRoulette onOpenPrompt={onOpenPrompt} />

        {/* Prompt of the day */}
        <Card className="relative flex flex-col gap-4 overflow-hidden p-5">
          <div className="axly-blob pointer-events-none absolute -right-10 -top-8 h-24 w-24 bg-[#F4C430]/25" aria-hidden="true" />
          <div className="relative flex items-center gap-2">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#F4C430]/25 text-[#B8860B]">
              <Sun size={17} />
            </span>
            <div>
              <h2 className="font-display text-base font-bold text-ink">{t("Prompt du jour", "Prompt of the day")}</h2>
              <p className="text-[12px] text-subtle">
                {t("Le même pour toute l'équipe — parfait pour briser la glace.", "The same one for the whole team — a perfect icebreaker.")}
              </p>
            </div>
          </div>
          {loading ? (
            <div className="h-32 animate-pulse rounded-xl bg-[var(--axly-elevated)]" />
          ) : data?.promptOfDay ? (
            <div className="relative flex flex-1 flex-col rounded-xl border border-[#F4C430]/30 bg-[#F4C430]/10 p-4">
              <h3 className="font-display text-[15px] font-semibold leading-snug text-ink">
                {data.promptOfDay.title}
              </h3>
              <p className="mt-1 line-clamp-3 text-[12.5px] leading-relaxed text-subtle">
                {data.promptOfDay.description}
              </p>
              <div className="mt-auto flex items-center justify-between pt-3">
                <div className="flex flex-wrap gap-1.5">
                  <Tag>{data.promptOfDay.categoryName}</Tag>
                </div>
                <Button size="sm" onClick={() => onOpenPrompt(data.promptOfDay!.id)}>
                  <ArrowRight size={13} /> {t("Découvrir", "Discover")}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line p-6 text-center">
              <AxlyMascot variant="sleep" size={72} />
              <p className="text-[12.5px] text-subtle">
                {t("Le prompt du jour arrive avec la première pépite publiée.", "The prompt of the day arrives with the first published gem.")}
              </p>
            </div>
          )}
        </Card>
      </section>

      {/* ========================= 5. FRESH FROM THE LAB ========================= */}
      <section>
        <SectionHeader
          title={t("Tout droit sortis du Labo", "Fresh from the Lab")}
          hint={t("Tout chaud, à peine sorti du bocal.", "Piping hot, straight out of the tank.")}
          actionLabel={t("Tout explorer", "Explore all")}
          onAction={() => onNavigate("explore")}
        />
        {/* trending chips */}
        {(data?.trending ?? []).length > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-subtle">
              <Flame size={12} className="text-brand" /> {t("ça buzze cette semaine", "buzzing this week")}
            </span>
            {(data?.trending ?? []).map((p) => (
              <button
                key={p.id}
                onClick={() => onOpenPrompt(p.id)}
                className="inline-flex max-w-[240px] cursor-pointer items-center gap-1.5 rounded-full border border-brand/30 bg-brand/[0.08] px-3 py-1 text-[12px] font-medium text-ink transition-all hover:-translate-y-0.5 hover:border-brand/60"
              >
                <span className="truncate">{p.title}</span>
                <span className="shrink-0 rounded-full bg-brand/15 px-1.5 text-[10px] font-bold text-brand tabular-nums">
                  {p.copyCount}
                </span>
              </button>
            ))}
          </div>
        )}
        {!loading && (data?.recent ?? []).length === 0 ? (
          <EmptyState
            variant="curious"
            title={t("Le labo est vide… pour l'instant !", "The lab is empty… for now!")}
            hint={t("Publiez le premier prompt et réveillez le playground.", "Publish the first prompt and wake the playground up.")}
            action={signedIn ? <Button onClick={onCreate}>{t("Balance le premier !", "Drop the first one!")}</Button> : undefined}
          />
        ) : (
          <div className="grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-4">
            {(data?.recent ?? []).map((p) => (
              <PromptCard key={p.id} prompt={p} maxTags={5} onOpen={onOpenPrompt} signedIn={signedIn} onSignIn={onSignIn} />
            ))}
          </div>
        )}
      </section>

      {/* ========================= 6. THE AXLY CLUB + DÉFIS ========================= */}
      <section className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink">
              <Users size={16} className="text-brand" /> {t("Le Club Axly", "The Axly Club")}
            </h2>
            <button
              onClick={() => onNavigate("community")}
              className="inline-flex cursor-pointer items-center gap-0.5 text-[13px] font-semibold text-brand hover:underline"
            >
              {t("Rejoindre la conversation", "Join the conversation")} <ChevronRight size={14} />
            </button>
          </div>
          <div className="space-y-3">
            {(data?.activity ?? []).slice(0, 7).map((a) => {
              const meta = ACTIVITY_ICON[a.type] ?? ACTIVITY_ICON.comment;
              return (
                <button
                  key={a.id}
                  onClick={() => a.promptId && onOpenPrompt(a.promptId)}
                  disabled={!a.promptId}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left text-[13px] transition-colors",
                    a.promptId && "cursor-pointer hover:bg-[var(--axly-elevated)]",
                  )}
                >
                  <Avatar name={a.actorName} size={26} />
                  <span className="min-w-0 flex-1 truncate text-subtle">
                    <span className="font-medium text-ink">{a.actorName.split(" ")[0]}</span>{" "}
                    {tActivity(a.detail)}
                    {a.promptTitle && <span className="text-ink"> “{a.promptTitle}”</span>}
                  </span>
                  <span className="shrink-0 text-[11px] text-subtle/70">{timeAgo(a.createdAt)}</span>
                </button>
              );
            })}
            {(data?.activity ?? []).length === 0 && !loading && (
              <div className="flex flex-col items-center gap-2 py-6 text-center">
                <AxlyMascot variant="wave" size={72} />
                <p className="text-[12.5px] text-subtle">
                  {t("Le club est calme — lancez la première discussion !", "The club is quiet — start the first discussion!")}
                </p>
              </div>
            )}
          </div>
        </Card>

        {/* Défis — optional contribution challenges, driven by real data */}
        <Card className="relative overflow-hidden p-5">
          <div className="axly-blob pointer-events-none absolute -bottom-8 -right-8 h-24 w-24 bg-peach/50" aria-hidden="true" />
          <div className="relative mb-4 flex items-center gap-2">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink">
              <Sparkles size={16} className="text-brand" /> {t("Défis du moment", "Challenges")}
            </h2>
          </div>
          {!signedIn ? (
            <div className="relative flex flex-col items-center gap-3 py-4 text-center">
              <AxlyMascot variant="proud" size={88} className="anim-float" />
              <p className="max-w-[240px] text-[12.5px] text-subtle">
                {t("Connectez-vous pour relever les défis et décrocher des badges.", "Sign in to take on challenges and earn badges.")}
              </p>
              <Button size="sm" onClick={onSignIn}>{t("Se connecter", "Sign in")}</Button>
            </div>
          ) : (
            <div className="relative space-y-4">
              <Challenge
                title={t("Publier votre premier prompt", "Publish your first prompt")}
                progress={Math.min(published, 1)}
                goal={1}
                done={badges.includes("first_prompt") || published >= 1}
                reward={t("Badge « Premier Prompt »", "“First Prompt” badge")}
              />
              <Challenge
                title={t("Publier 5 prompts au labo", "Publish 5 prompts to the lab")}
                progress={Math.min(published, 5)}
                goal={5}
                done={badges.includes("top_contributor")}
                reward={t("Badge « Contributeur d'élite »", "“Top Contributor” badge")}
              />
              <Challenge
                title={t("Grimper sur le podium Top 3", "Climb onto the Top 3 podium")}
                progress={badges.includes("top3_winner") ? 1 : 0}
                goal={1}
                done={badges.includes("top3_winner")}
                reward={t("Badge « Vainqueur du Top 3 »", "“Top 3 Winner” badge")}
              />
              <p className="pt-1 text-[11px] text-subtle">
                {t(
                  "Les défis sont facultatifs — aucune obligation, juste de la bonne humeur.",
                  "Challenges are optional — no obligation, just good vibes.",
                )}
              </p>
            </div>
          )}
        </Card>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Challenge row — real progress from the signed-in user's stats
// ---------------------------------------------------------------------------
function Challenge({
  title,
  progress,
  goal,
  done,
  reward,
}: {
  title: string;
  progress: number;
  goal: number;
  done: boolean;
  reward: string;
}) {
  const { t } = useI18n();
  const pct = Math.min(100, Math.round((progress / goal) * 100));
  return (
    <div>
      <div className="flex items-center gap-2">
        {done ? (
          <CheckCircle2 size={15} className="shrink-0 text-ok" />
        ) : (
          <Circle size={15} className="shrink-0 text-subtle/50" />
        )}
        <span className={cn("flex-1 text-[13px] font-medium", done ? "text-ink line-through opacity-60" : "text-ink")}>
          {title}
        </span>
        <span className="shrink-0 text-[11px] font-bold tabular-nums text-subtle">
          {progress}/{goal}
        </span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--axly-elevated)]">
        <div
          className={cn("h-full rounded-full transition-all duration-500", done ? "bg-ok" : "bg-brand")}
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="mt-1 text-[11px] text-subtle">
        {done ? t("Récompense décrochée :", "Reward unlocked:") : t("Récompense :", "Reward:")}
        {done ? " 🎉" : ""} {reward}
      </p>
    </div>
  );
}

function SectionHeader({
  title,
  hint,
  actionLabel,
  onAction,
}: {
  title: string;
  hint?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="mb-3.5 flex items-end justify-between gap-3">
      <div>
        <h2 className="font-display text-lg font-bold tracking-tight text-ink">{title}</h2>
        {hint && <p className="text-xs text-subtle">{hint}</p>}
      </div>
      {actionLabel && onAction && (
        <button onClick={onAction} className="inline-flex items-center gap-0.5 text-[13px] font-semibold text-brand hover:underline cursor-pointer">
          {actionLabel} <ChevronRight size={14} />
        </button>
      )}
    </div>
  );
}
