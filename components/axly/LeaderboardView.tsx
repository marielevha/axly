"use client";
import { translate } from "@/lib/translations";

import { ApiErrorNotice } from "@/components/axly/ApiErrorNotice";

import { useEffect, useState } from "react";
import { currentWorkspaceSlug } from '@/lib/workspace-client';
import type { WorkspaceOverview } from '@/lib/workspace-types';
import { Flame, Calendar, Copy, Layers } from "lucide-react";
import { useApi } from "@/lib/client";
import { useI18n } from "@/lib/i18n";
import type { Prompt, Category } from "@/lib/types";
import { Podium } from "@/components/axly/Podium";
import { PromptRow } from "@/components/axly/PromptCard";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

type Scope = "all" | "month" | "copies";

export function LeaderboardView({ onOpenPrompt }: { onOpenPrompt: (id: string) => void }) {
  const [scope, setScope] = useState<Scope>("all");
  const [category, setCategory] = useState<string>("all");
  const [slug, setSlug] = useState<string | null>(null), [teamId, setTeamId] = useState('');
  useEffect(() => setSlug(currentWorkspaceSlug()), []);
  const workspaceApi = useApi<WorkspaceOverview>(slug ? `/api/workspaces/${slug}` : null);
  const me = useApi<{ email: string }>('/api/me');
  const memberId = workspaceApi.data?.members.find(member => member.email === me.data?.email)?.user_id;
  const teams = workspaceApi.data?.teams.filter(team => memberId && team.member_ids.includes(memberId)) ?? [];
  const { t, lang } = useI18n();
  const { data, loading, error: loadError, reload: retryLoad } = useApi<{ top: { rank: number; prompt: Prompt }[]; categories: Category[] }>(
    `/api/top?scope=${scope}&category=${category}&limit=10${teamId ? `&teamId=${encodeURIComponent(teamId)}` : ''}`,
  );

  const SCOPES: { key: Scope; label: string; icon: React.ElementType }[] = [
    { key: "all", label: t("LeaderboardView.all.time"), icon: Layers },
    { key: "month", label: t("LeaderboardView.this.month"), icon: Calendar },
    { key: "copies", label: t("LeaderboardView.most.copied"), icon: Copy },
  ];

  if (loadError) return <ApiErrorNotice message={loadError} onRetry={retryLoad} />;

  return (
    <div className="space-y-5">
      {slug && <label className="block max-w-sm text-xs text-subtle">{translate(lang, "components.axly.LeaderboardView.ranking.scope")}<select aria-label={translate(lang, "components.axly.LeaderboardView.ranking.scope")} className="input mt-2 w-full" value={teamId} onChange={event => setTeamId(event.target.value)}><option value="">{translate(lang, "components.axly.LeaderboardView.publications.across.the.organization")}</option>{teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}</select></label>}
      <div>
        <h1 className="font-display text-xl font-bold tracking-tight text-ink">{t("AxlyApp.the.podium")}</h1>
        <p className="text-sm text-subtle">
          {t("LeaderboardView.ranked.by.weighted.score.bayesian.average.rewards.quality")}
        </p>
      </div>

      {/* scope tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex overflow-hidden rounded-lg border border-line">
          {SCOPES.map((s) => (
            <button
              key={s.key}
              onClick={() => setScope(s.key)}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 px-3 text-[13px] font-medium cursor-pointer transition-colors",
                scope === s.key ? "bg-brand text-white" : "text-subtle hover:text-ink",
              )}
            >
              <s.icon size={14} /> {s.label}
            </button>
          ))}
        </div>
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="input h-9 max-w-[180px]">
          <option value="all">{t("LeaderboardView.all.categories")}</option>
          {(data?.categories ?? []).map((c) => (
            <option key={c.id} value={c.slug}>{c.name}</option>
          ))}
        </select>
      </div>

      {/* Podium */}
      {loading && !data ? (
        <div className="flex justify-center py-16"><Loader2 className="animate-spin text-subtle" size={22} /></div>
      ) : (
        <Podium top={(data?.top ?? []).slice(0, 3)} onOpen={onOpenPrompt} />
      )}

      {/* full leaderboard */}
      <div>
        <h2 className="mb-2 font-display text-base font-semibold text-ink">{t("LeaderboardView.full.ranking")}</h2>
        <div className="overflow-hidden rounded-xl border border-line bg-panel">
          {loading && !data ? (
            <div className="flex justify-center py-10"><Loader2 className="animate-spin text-subtle" size={20} /></div>
          ) : (data?.top ?? []).length <= 3 ? (
            <p className="px-4 py-6 text-center text-sm text-subtle">
              {t("LeaderboardView.fewer.than.4.qualified.prompts.the.leaderboard.will")}
            </p>
          ) : (
            (data?.top ?? []).slice(3).map((item) => (
              <div key={item.prompt.id} className="relative">
                <span className="absolute left-3 top-1/2 z-10 -translate-y-1/2 rounded-full bg-[var(--axly-elevated)] px-2 py-0.5 text-[11px] font-bold text-subtle tabular-nums">
                  #{item.rank}
                </span>
                <div className="pl-14">
                  <PromptRow prompt={item.prompt} onOpen={onOpenPrompt} />
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* method explanation */}
      <div className="flex items-start gap-3 rounded-xl border border-line bg-panel p-4">
        <Flame size={18} className="mt-0.5 shrink-0 text-brand" />
        <p className="text-[13px] leading-relaxed text-subtle">
          <span className="font-semibold text-ink">{t("LeaderboardView.how.the.score.works")}</span>{" "}
          {t("LeaderboardView.each.prompt.gets")}{" "}
          <code className="rounded bg-[var(--axly-elevated)] px-1 font-mono text-[12px] text-brand">
            (n / (n + 5)) × R + (5 / (n + 5)) × C
          </code>{" "}
          {t("LeaderboardView.where.n.is.its.review.count.r.its")}
        </p>
      </div>
    </div>
  );
}
