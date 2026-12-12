"use client";
import { ApiErrorNotice } from "@/components/axly/ApiErrorNotice";

import { useState } from "react";
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip,
  CartesianGrid, PieChart, Pie, Cell, Legend,
} from "recharts";
import { Download, Rocket, Copy, Star, MessageSquare } from "lucide-react";
import { useApi } from "@/lib/client";
import { useI18n } from "@/lib/i18n";
import { Card, Button } from "@/components/axly/ui";
import { cn } from "@/lib/utils";

interface AnalyticsPayload {
  days: number;
  promptSeries: { day: string; n: number }[];
  copySeries: { day: string; n: number }[];
  ratingSeries: { day: string; n: number }[];
  commentSeries: { day: string; n: number }[];
  categorySplit: { name: string; value: number }[];
  contributors: { name: string; prompts: number; copies: number; reviews: number }[];
  popular: { id: string; title: string; copies: number; rating: number }[];
  bestRated: { id: string; title: string; copies: number; rating: number }[];
}

const PIE_COLORS = ["#EB6739", "#FED7AA", "#38BDF8", "#2DD4BF", "#A78BFA", "#F4C430", "#F472B6", "#FB923C"];

function fmtDay(d: string): string {
  return d.slice(5); // MM-DD
}

const tooltipStyle = {
  backgroundColor: "var(--axly-elevated)",
  border: "1px solid var(--axly-border)",
  borderRadius: "8px",
  fontSize: "12px",
  color: "var(--axly-text)",
};

export function AnalyticsView() {
  const [days, setDays] = useState(30);
  const { t } = useI18n();
  const { data, loading, error: loadError, reload: retryLoad } = useApi<AnalyticsPayload>(`/api/analytics?days=${days}`);

  const merged = (data?.promptSeries ?? []).map((r, i) => ({
    day: fmtDay(r.day),
    prompts: r.n,
    copies: data?.copySeries[i]?.n ?? 0,
    reviews: data?.ratingSeries[i]?.n ?? 0,
    comments: data?.commentSeries[i]?.n ?? 0,
  }));

  if (loadError) return <ApiErrorNotice message={loadError} onRetry={retryLoad} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-ink">{t("AnalyticsView.analytics")}</h1>
          <p className="text-sm text-subtle">{t("AnalyticsView.hub.health.growth.usage.quality.and.community.engagement")}</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex overflow-hidden rounded-lg border border-line">
            {[7, 30, 90].map((d) => (
              <button
                key={d}
                onClick={() => setDays(d)}
                className={cn(
                  "h-9 px-3 text-[13px] font-medium cursor-pointer transition-colors",
                  days === d ? "bg-brand text-white" : "text-subtle hover:text-ink",
                )}
              >
                {d}{t("AnalyticsView.d")}
              </button>
            ))}
          </div>
          <Button
            variant="outline"
            onClick={() => { window.location.href = `/api/analytics?days=${days}&format=csv`; }}
          >
            <Download size={14} /> {t("AnalyticsView.export.csv")}
          </Button>
        </div>
      </div>

      {loading || !data ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-64 animate-pulse rounded-xl border border-line bg-panel" />
          ))}
        </div>
      ) : (
        <>
          {/* Growth */}
          <div className="grid gap-4 md:grid-cols-2">
            <ChartCard title={t("AnalyticsView.prompts.published")} icon={Rocket} color="#EB6739">
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart data={merged}>
                  <defs>
                    <linearGradient id="gPrompts" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#EB6739" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#EB6739" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--axly-border)" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="day" tick={{ fontSize: 10, fill: "var(--axly-muted)" }} interval="preserveStartEnd" />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "var(--axly-muted)" }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area type="monotone" dataKey="prompts" stroke="#EB6739" strokeWidth={2} fill="url(#gPrompts)" />
                </AreaChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title={t("AnalyticsView.prompt.copies")} icon={Copy} color="#2DD4BF">
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart data={merged}>
                  <defs>
                    <linearGradient id="gCopies" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#2DD4BF" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#2DD4BF" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--axly-border)" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="day" tick={{ fontSize: 10, fill: "var(--axly-muted)" }} interval="preserveStartEnd" />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "var(--axly-muted)" }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area type="monotone" dataKey="copies" stroke="#2DD4BF" strokeWidth={2} fill="url(#gCopies)" />
                </AreaChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title={t("AnalyticsView.reviews.given")} icon={Star} color="#F4C430">
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart data={merged}>
                  <defs>
                    <linearGradient id="gReviews" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#F4C430" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#F4C430" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--axly-border)" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="day" tick={{ fontSize: 10, fill: "var(--axly-muted)" }} interval="preserveStartEnd" />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "var(--axly-muted)" }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area type="monotone" dataKey="reviews" stroke="#F4C430" strokeWidth={2} fill="url(#gReviews)" />
                </AreaChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title={t("AnalyticsView.comments.activity")} icon={MessageSquare} color="#38BDF8">
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart data={merged}>
                  <defs>
                    <linearGradient id="gComments" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#38BDF8" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#38BDF8" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--axly-border)" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="day" tick={{ fontSize: 10, fill: "var(--axly-muted)" }} interval="preserveStartEnd" />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "var(--axly-muted)" }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area type="monotone" dataKey="comments" stroke="#38BDF8" strokeWidth={2} fill="url(#gComments)" />
                </AreaChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {/* Category split */}
            <ChartCard title={t("AnalyticsView.prompts.by.category")} icon={Rocket} color="#EB6739">
              <ResponsiveContainer width="100%" height={240}>
                <PieChart>
                  <Pie
                    data={data.categorySplit.filter((c) => c.value > 0)}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={55}
                    outerRadius={85}
                    paddingAngle={2}
                  >
                    {data.categorySplit.filter((c) => c.value > 0).map((entry, i) => (
                      <Cell key={entry.name} fill={PIE_COLORS[i % PIE_COLORS.length]} stroke="var(--axly-bg)" />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: "11px", color: "var(--axly-muted)" }} />
                </PieChart>
              </ResponsiveContainer>
            </ChartCard>

            {/* Contributor activity */}
            <ChartCard title={t("AnalyticsView.contributor.activity")} icon={Star} color="#F4C430">
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={data.contributors} layout="vertical" margin={{ left: 10 }}>
                  <CartesianGrid stroke="var(--axly-border)" strokeDasharray="3 3" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 10, fill: "var(--axly-muted)" }} />
                  <YAxis type="category" dataKey="name" width={90} tick={{ fontSize: 10, fill: "var(--axly-muted)" }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="prompts" name="prompts" fill="#EB6739" radius={[0, 4, 4, 0]} />
                  <Bar dataKey="copies" name="copies" fill="#2DD4BF" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>

          {/* Top lists */}
          <div className="grid gap-4 md:grid-cols-2">
            <Card className="p-4">
              <h3 className="mb-3 font-display text-[15px] font-semibold text-ink">{t("AnalyticsView.most.popular")}</h3>
              <Ranked list={data.popular} metricLabel={t("AnalyticsView.copies")} metric={(x) => String(x.copies)} />
            </Card>
            <Card className="p-4">
              <h3 className="mb-3 font-display text-[15px] font-semibold text-ink">{t("AnalyticsView.best.rated")}</h3>
              <Ranked list={data.bestRated} metricLabel={t("AnalyticsView.avg.rating")} metric={(x) => `${x.rating}★`} />
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function ChartCard({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: React.ElementType;
  color?: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="p-4">
      <h3 className="mb-3 flex items-center gap-2 font-display text-[15px] font-semibold text-ink">
        <Icon size={15} className="text-brand" /> {title}
      </h3>
      {children}
    </Card>
  );
}

function Ranked({
  list,
  metricLabel,
  metric,
}: {
  list: { id: string; title: string; copies: number; rating: number }[];
  metricLabel: string;
  metric: (x: { copies: number; rating: number }) => string;
}) {
  const { t: tr } = useI18n();
  return (
    <div className="space-y-2">
      {list.map((p, i) => (
        <div key={p.id} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2">
          <span className="w-5 text-center font-display text-[13px] font-bold text-subtle tabular-nums">{i + 1}</span>
          <span className="min-w-0 flex-1 truncate text-[13px] text-ink">{p.title}</span>
          <span className="text-xs tabular-nums text-subtle">{metric(p)}</span>
        </div>
      ))}
      {list.length === 0 && <p className="text-xs text-subtle">{tr("components.axly.AnalyticsView.no.data.yet")}</p>}
    </div>
  );
}
