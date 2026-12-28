"use client";
import { translate } from "@/lib/translations";

import { ApiErrorNotice } from "@/components/axly/ApiErrorNotice";

import { Crown, Rocket, Star, MessageSquare, Copy, Sparkles, TrendingUp, Flame } from "lucide-react";
import { useListPage } from '@/lib/use-list-page';
import { PaginationControls } from './PaginationControls';
import type { Pagination } from '@/lib/pagination';
import { useApi } from "@/lib/client";
import { useI18n, tActivity } from "@/lib/i18n";
import { BadgeChip } from "@/components/axly/BadgeCollection";
import type { ContributorProfile, ActivityItem } from "@/lib/types";
import { AxlyMascot, type MascotVariant } from "@/components/axly/AxlyMascot";
import { Card, Avatar, timeAgo } from "@/components/axly/ui";
import { cn } from "@/lib/utils";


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

export function CommunityView({ onOpenPrompt, meEmail }: { onOpenPrompt: (id: string) => void; meEmail: string | null }) {
  const [page, setPage] = useListPage('community-activity');
  const [membersPage, setMembersPage] = useListPage('community-members');
  const { data, loading, error: loadError, reload: retryLoad } = useApi<{ members: ContributorProfile[]; activity: ActivityItem[]; pagination?: Pagination; membersPagination?: Pagination }>(`/api/community?page=${page}&membersPage=${membersPage}`);
  const { t, lang } = useI18n();

  if (loadError) return <ApiErrorNotice message={loadError} onRetry={retryLoad} />;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-xl font-bold tracking-tight text-ink">{t("AxlyApp.the.club")}</h1>
        <p className="text-sm text-subtle">{t("CommunityView.the.people.behind.the.prompts.and.everything.happening")}</p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        {/* Contributors */}
        <section>
          <h2 className="mb-3 font-display text-base font-semibold text-ink">{t("CommunityView.contributors")}</h2>
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-28 animate-pulse rounded-xl border border-line bg-panel" />
              ))}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {(data?.members ?? []).map((m) => (
                <Card key={m.email} className="flex flex-col gap-3 p-4 transition-all hover:border-brand/30">
                  <div className="flex items-center gap-3">
                    <Avatar name={m.name} color={m.color} size={38} />
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink">
                        {m.name}
                        {meEmail === m.email && <span className="ml-1 text-[10px] text-brand">{t("CommunityView.you")}</span>}
                      </p>
                      <p className="truncate text-[11px] text-subtle">{m.title} · {m.team}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-1 text-center">
                    <Stat value={m.promptCount} label={t("AccountsView.prompts")} />
                    <Stat value={m.avgRating ? `${m.avgRating}★` : "—"} label={t("CommunityView.avg")} />
                    <Stat value={m.copiesReceived} label={t("AnalyticsView.copies")} />
                    <Stat value={m.reviewsReceived} label={t("CommunityView.reviews")} />
                  </div>

                  {m.badges.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 border-t border-line pt-2.5">
                      {m.badges.map((b) => (
                        <BadgeChip key={b} badgeKey={b} />
                      ))}
                      {m.top3Count > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#F4C430]/15 px-2 py-0.5 text-[10px] font-semibold text-[#F4C430]">
                          <Crown size={10} /> {" "}{translate(lang, "components.axly.CommunityView.top.3")}{m.top3Count}
                        </span>
                      )}
                    </div>
                  )}
                </Card>
              ))}
            </div>
          )}
          <PaginationControls pagination={data?.membersPagination} label={t("CommunityView.contributors")} onPage={setMembersPage} loading={loading} />
        </section>

        {/* Activity feed */}
        <section>
          <h2 className="mb-3 font-display text-base font-semibold text-ink">{t("CommunityView.live.activity")}</h2>
          <Card className="max-h-[600px] overflow-y-auto p-4">
            <div className="space-y-3">
              {(data?.activity ?? []).map((a) => {
                const meta = ACTIVITY_ICON[a.type] ?? ACTIVITY_ICON.comment;
                return (
                  <button
                    key={a.id}
                    onClick={() => a.promptId && onOpenPrompt(a.promptId)}
                    disabled={!a.promptId}
                    className={cn(
                      "flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left text-[13px] transition-colors",
                      a.promptId && "cursor-pointer hover:bg-[var(--axly-elevated)]",
                    )}
                  >
                    <span
                      className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
                      style={{ background: `${meta.color}1F`, color: meta.color }}
                    >
                      <meta.icon size={13} />
                    </span>
                    <span className="min-w-0 flex-1 text-subtle">
                      <span className="font-medium text-ink">{a.actorName}</span> {tActivity(a.detail)}
                      {a.promptTitle && (
                        <span className="block truncate text-[11px] text-ink/70">“{a.promptTitle}”</span>
                      )}
                    </span>
                    <span className="shrink-0 text-[10px] text-subtle/70">{timeAgo(a.createdAt)}</span>
                  </button>
                );
              })}
              {(data?.activity ?? []).length === 0 && !loading && (
                <p className="py-6 text-center text-sm text-subtle">{t("CommunityView.quiet.hub.for.now")}</p>
              )}
            </div>
          </Card>
          <PaginationControls pagination={data?.pagination} label={t("CommunityView.live.activity")} onPage={setPage} loading={loading} compact />
        </section>
      </div>
    </div>
  );
}

function Stat({ value, label }: { value: string | number; label: string }) {
  return (
    <span>
      <span className="block font-display text-sm font-bold tabular-nums text-ink">{value}</span>
      <span className="block text-[10px] text-subtle">{label}</span>
    </span>
  );
}

export { BadgeChip } from "@/components/axly/BadgeCollection";
