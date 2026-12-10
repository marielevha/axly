"use client";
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
  const { t } = useI18n();
  const { data, loading, error: loadError, reload: retryLoad } = useApi<{ top: { rank: number; prompt: Prompt }[]; categories: Category[] }>(
    `/api/top?scope=${scope}&category=${category}&limit=10${teamId ? `&teamId=${encodeURIComponent(teamId)}` : ''}`,
  );

  const SCOPES: { key: Scope; label: string; icon: React.ElementType }[] = [
    { key: "all", label: t("Depuis toujours", "All-time"), icon: Layers },
    { key: "month", label: t("Ce mois-ci", "This month"), icon: Calendar },
    { key: "copies", label: t("Les plus copiés", "Most copied"), icon: Copy },
  ];

  if (loadError) return <ApiErrorNotice message={loadError} onRetry={retryLoad} />;

  return (
    <div className="space-y-5">
      {slug && <label className="block max-w-sm text-xs text-subtle">Périmètre du classement<select aria-label="Périmètre du classement" className="input mt-2 w-full" value={teamId} onChange={event => setTeamId(event.target.value)}><option value="">Publications de toute l’organisation</option>{teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}</select></label>}
      <div>
        <h1 className="font-display text-xl font-bold tracking-tight text-ink">{t("Le Podium", "The Podium")}</h1>
        <p className="text-sm text-subtle">
          {t(
            "Classés par score pondéré — la moyenne bayésienne récompense la qualité ET le volume d'avis. Minimum 3 avis pour se qualifier.",
            "Ranked by weighted score — bayesian average rewards quality and review volume. Minimum 3 reviews to qualify.",
          )}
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
          <option value="all">{t("Toutes les catégories", "All categories")}</option>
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
        <h2 className="mb-2 font-display text-base font-semibold text-ink">{t("Classement complet", "Full ranking")}</h2>
        <div className="overflow-hidden rounded-xl border border-line bg-panel">
          {loading && !data ? (
            <div className="flex justify-center py-10"><Loader2 className="animate-spin text-subtle" size={20} /></div>
          ) : (data?.top ?? []).length <= 3 ? (
            <p className="px-4 py-6 text-center text-sm text-subtle">
              {t(
                "Moins de 4 prompts qualifiés — le classement grandira à mesure que les avis arrivent.",
                "Fewer than 4 qualified prompts — the leaderboard will grow as reviews come in.",
              )}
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
          <span className="font-semibold text-ink">{t("Comment fonctionne le score.", "How the score works.")}</span>{" "}
          {t(
            "Chaque prompt reçoit",
            "Each prompt gets",
          )}{" "}
          <code className="rounded bg-[var(--axly-elevated)] px-1 font-mono text-[12px] text-brand">
            (n / (n + 5)) × R + (5 / (n + 5)) × C
          </code>{" "}
          {t(
            "où n est son nombre d'avis, R sa note moyenne et C la moyenne globale du hub. Les prompts récents doivent obtenir un consensus communautaire avant de pouvoir dominer le classement — un seul avis 5★ ne peut pas couronner un champion.",
            "where n is its review count, R its average rating and C the global average across the hub. Early prompts need community consensus before they can top the chart — no single 5★ review can crown a champion.",
          )}
        </p>
      </div>
    </div>
  );
}
