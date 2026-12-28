"use client";
import { translate } from "@/lib/translations";

import { PaginationControls } from '../PaginationControls';
import { useListPage } from '@/lib/use-list-page';
import type { Pagination } from '@/lib/pagination';
import { scopedFetch } from '@/lib/workspace-client';


import { useEffect, useState } from "react";
import { Gift, Loader2, Search, Undo2, UserCheck } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useApi, apiSend } from "@/lib/client";
import { cn } from "@/lib/utils";
import type { StudioBadge } from "@/lib/badge-rules";
import { invalidateBadges } from "@/lib/badge-client";
import { BadgeVisual } from "@/components/axly/BadgeVisual";
import { Avatar, Button, Card, Modal, EmptyState } from "@/components/axly/ui";
import { ACTION_LABELS, ErrorNote, Field, fmtDate, inputCls, selectCls, textareaCls } from "@/components/axly/studio/shared";

interface Assignment {
  id: string;
  badgeId: string;
  badgeName: string;
  userEmail: string;
  userName: string;
  periodKey: string;
  source: string;
  status: string;
  awardedAt: string | null;
  awardedBy: string | null;
  reason: string | null;
  ruleVersion: number;
  revokedAt: string | null;
  revokedBy: string | null;
  revokeReason: string | null;
}
interface HistoryRow {
  id: string;
  badgeName: string;
  userEmail: string;
  userName: string;
  action: string;
  actor: string | null;
  reason: string | null;
  createdAt: string | null;
}
interface Member {
  email: string;
  name: string;
  color: string | null;
  demo: boolean;
}

export function AssignmentsPanel({ badges, initialBadgeId, onChanged }: { badges: StudioBadge[]; initialBadgeId?: string | null; onChanged: () => void }) {
  const { t, lang } = useI18n();
  const [badgeId, setBadgeId] = useState(initialBadgeId ?? "");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [showRevoked, setShowRevoked] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(id);
  }, [q]);
  useEffect(() => {
    if (initialBadgeId) setBadgeId(initialBadgeId);
  }, [initialBadgeId]);

  const [page, setPage] = useListPage('badge-assignments', `${badgeId}:${query}:${showRevoked}`);
  const [historyPage, setHistoryPage] = useListPage('badge-history', badgeId);
  const url = `/api/studio/assignments?badgeId=${encodeURIComponent(badgeId)}&q=${encodeURIComponent(query)}&includeRevoked=${showRevoked}&page=${page}&historyPage=${historyPage}`;
  const { data, loading, reload } = useApi<{ assignments: Assignment[]; history: HistoryRow[]; pagination?: Pagination; historyPagination?: Pagination }>(url);
  const [awardOpen, setAwardOpen] = useState(false);
  const [revoking, setRevoking] = useState<Assignment | null>(null);

  const byId = new Map(badges.map((b) => [b.id, b]));
  const list = (data?.assignments ?? []).filter((a) => showRevoked || a.status !== "revoked");

  const refresh = () => {
    reload();
    invalidateBadges();
    onChanged();
  };

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-col gap-2 md:flex-row md:items-center">
          <select className={cn(selectCls, "md:w-64")} value={badgeId} onChange={(e) => setBadgeId(e.target.value)} aria-label={t("studio.AssignmentsPanel.badge")}>
            <option value="">{t("studio.AssignmentsPanel.all.badges")}</option>
            {badges.map((b) => (
              <option key={b.id} value={b.id}>
                {lang === "en" && b.nameEn ? b.nameEn : b.name}
              </option>
            ))}
          </select>
          <div className="relative md:flex-1">
            <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-subtle" />
            <input className={cn(inputCls, "pl-8")} placeholder={t("studio.AssignmentsPanel.search.a.member")} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-[12.5px] text-subtle">
            <input type="checkbox" checked={showRevoked} onChange={(e) => setShowRevoked(e.target.checked)} className="accent-[#EB6739]" />
            {t("studio.AssignmentsPanel.include.revoked")}
          </label>
          <Button size="sm" onClick={() => setAwardOpen(true)}>
            <Gift size={14} /> {t("studio.AssignmentsPanel.award.manually")}
          </Button>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {loading && !data ? (
          <div className="flex justify-center py-12 text-subtle">
            <Loader2 className="animate-spin" size={18} />
          </div>
        ) : list.length === 0 ? (
          <div className="p-4">
            <EmptyState
              variant="curious"
              title={t("studio.AssignmentsPanel.no.awards")}
              hint={t("studio.AssignmentsPanel.no.member.holds.this.badge.with.these.filters")}
              action={
                <Button size="sm" onClick={() => setAwardOpen(true)}>
                  <Gift size={14} /> {t("studio.AssignmentsPanel.award.manually")}
                </Button>
              }
            />
          </div>
        ) : (
          <>
            {/* desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-[13px]">
                <thead className="sticky top-0 bg-page text-left text-[11px] uppercase tracking-wide text-subtle">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">{t("AccountsView.member")}</th>
                    <th className="px-4 py-2.5 font-semibold">{t("studio.AssignmentsPanel.badge")}</th>
                    <th className="px-4 py-2.5 font-semibold">{t("studio.AssignmentsPanel.source")}</th>
                    <th className="px-4 py-2.5 font-semibold">{t("MailAdminView.date")}</th>
                    <th className="px-4 py-2.5 font-semibold">{t("AccountsView.status")}</th>
                    <th className="px-4 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {list.map((a) => {
                    const b = byId.get(a.badgeId);
                    return (
                      <tr key={a.id} className="h-12 hover:bg-page/60">
                        <td className="px-4">
                          <div className="flex items-center gap-2">
                            <Avatar name={a.userName} size={26} />
                            <div className="min-w-0">
                              <p className="truncate font-medium text-ink">{a.userName}</p>
                              <p className="truncate text-[11px] text-subtle">{a.userEmail}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4">
                          <div className="flex items-center gap-2">
                            {b && <BadgeVisual design={b.design} rarity={b.rarity} size={24} />}
                            <span className="text-ink">{a.badgeName}</span>
                            {a.periodKey !== "once" && <span className="font-mono text-[11px] text-subtle">{a.periodKey}</span>}
                          </div>
                        </td>
                        <td className="px-4 text-subtle">
                          {a.source === "manual" ? (
                            <span title={a.reason ?? ""}>{t("studio.AssignmentsPanel.manual")} · {a.awardedBy}</span>
                          ) : (
                            <span>{t("studio.AssignmentsPanel.automatic")} {" "}{translate(lang, "components.axly.studio.AssignmentsPanel.v")}{a.ruleVersion}</span>
                          )}
                        </td>
                        <td className="px-4 tabular-nums text-subtle">{fmtDate(a.awardedAt, lang)}</td>
                        <td className="px-4">
                          {a.status === "revoked" ? (
                            <span className="rounded-full bg-[#DC2626]/10 px-2 py-0.5 text-[11px] font-semibold text-[#DC2626]" title={a.revokeReason ?? ""}>
                              {t("studio.AssignmentsPanel.revoked")}
                            </span>
                          ) : (
                            <span className="rounded-full bg-[#16A34A]/15 px-2 py-0.5 text-[11px] font-semibold text-[#16A34A]">{t("AccountsView.active.54e81f")}</span>
                          )}
                        </td>
                        <td className="px-4 text-right">
                          {a.status !== "revoked" && (
                            <Button variant="ghost" size="sm" onClick={() => setRevoking(a)}>
                              <Undo2 size={13} /> {t("studio.AssignmentsPanel.revoke")}
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {/* mobile cards */}
            <ul className="divide-y divide-line md:hidden">
              {list.map((a) => {
                const b = byId.get(a.badgeId);
                return (
                  <li key={a.id} className="flex items-center gap-3 p-3">
                    {b && <BadgeVisual design={b.design} rarity={b.rarity} size={32} />}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium text-ink">{a.userName}</p>
                      <p className="truncate text-[11.5px] text-subtle">
                        {a.badgeName} · {fmtDate(a.awardedAt, lang)} · {a.source === "manual" ? t("studio.AssignmentsPanel.manual.81ab4c") : t("studio.AssignmentsPanel.auto")}
                      </p>
                    </div>
                    {a.status === "revoked" ? (
                      <span className="text-[11px] font-semibold text-[#DC2626]">{t("studio.AssignmentsPanel.revoked")}</span>
                    ) : (
                      <Button variant="ghost" size="sm" onClick={() => setRevoking(a)} aria-label={t("studio.AssignmentsPanel.revoke")}>
                        <Undo2 size={13} />
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Card>

      <PaginationControls pagination={data?.pagination} label={t("studio.StudioView.awards")} onPage={setPage} loading={loading} />
      <Card className="p-4">
        <h3 className="mb-2 font-display text-[15px] font-semibold text-ink">{t("studio.AssignmentsPanel.award.log")}</h3>
        {(data?.history ?? []).length === 0 ? (
          <p className="text-[12.5px] text-subtle">{t("studio.AssignmentsPanel.nothing.yet")}</p>
        ) : (
          <ul className="divide-y divide-line">
            {(data?.history ?? []).map((h) => (
              <li key={h.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 py-2 text-[12.5px]">
                <span className="font-medium text-ink">{h.userName}</span>
                <span className="text-subtle">{translate(lang, "studio.StudioView.message")}{" "}{lang === "fr" ? ACTION_LABELS[h.action]?.fr ?? h.action : ACTION_LABELS[h.action]?.en ?? h.action}</span>
                <span className="font-medium text-ink">{h.badgeName}</span>
                {h.reason && <span className="text-subtle">« {h.reason} »</span>}
                <span className="ml-auto text-[11.5px] text-subtle">
                  {h.actor && h.actor !== "system" ? `${h.actor} · ` : ""}
                  {fmtDate(h.createdAt, lang, true)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <PaginationControls pagination={data?.historyPagination} label={t("studio.AssignmentsPanel.award.log")} onPage={setHistoryPage} loading={loading} />
      <AwardModal
        open={awardOpen}
        badges={badges}
        defaultBadgeId={badgeId}
        onClose={() => setAwardOpen(false)}
        onDone={() => {
          setAwardOpen(false);
          refresh();
        }}
      />
      <RevokeModal
        assignment={revoking}
        onClose={() => setRevoking(null)}
        onDone={() => {
          setRevoking(null);
          refresh();
        }}
      />
    </div>
  );
}

function AwardModal({
  open,
  badges,
  defaultBadgeId,
  onClose,
  onDone,
}: {
  open: boolean;
  badges: StudioBadge[];
  defaultBadgeId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t, lang } = useI18n();
  const usable = badges.filter((b) => b.status !== "archived");
  const [badgeId, setBadgeId] = useState("");
  const [search, setSearch] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [picked, setPicked] = useState<Member | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setBadgeId(defaultBadgeId || usable[0]?.id || "");
    setPicked(null);
    setReason("");
    setError(null);
    setSearch("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => {
      scopedFetch(`/api/studio/users?q=${encodeURIComponent(search.trim())}`, { cache: "no-store" })
        .then((r) => r.json())
        .then((d: { users?: Member[] }) => setMembers(d.users ?? []))
        .catch(() => setMembers([]));
    }, 250);
    return () => clearTimeout(id);
  }, [search, open]);

  const submit = async () => {
    if (!picked || !badgeId) return;
    if (reason.trim().length < 5) {
      setError(t("studio.AssignmentsPanel.a.justification.of.at.least.5.characters.is"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiSend("/api/studio/assignments", "POST", { badgeId, userEmail: picked.email, reason: reason.trim() });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("studio.AssignmentsPanel.failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose}>
      <div className="space-y-3 p-5">
        <h3 className="flex items-center gap-2 font-display text-lg font-semibold text-ink">
          <Gift size={18} className="text-brand" /> {t("studio.AssignmentsPanel.award.a.badge")}
        </h3>
        <Field label={t("studio.AssignmentsPanel.badge")}>
          <select className={selectCls} value={badgeId} onChange={(e) => setBadgeId(e.target.value)}>
            {usable.map((b) => (
              <option key={b.id} value={b.id}>
                {lang === "en" && b.nameEn ? b.nameEn : b.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("AccountsView.member")}>
          {picked ? (
            <div className="flex items-center gap-2 rounded-md border border-brand/40 bg-brand/5 px-2.5 py-1.5">
              <Avatar name={picked.name} color={picked.color ?? undefined} size={24} />
              <span className="flex-1 truncate text-[13px] text-ink">
                {picked.name} <span className="text-subtle">· {picked.email}</span>
              </span>
              <button type="button" className="cursor-pointer text-[12px] font-semibold text-brand" onClick={() => setPicked(null)}>
                {t("studio.AssignmentsPanel.change")}
              </button>
            </div>
          ) : (
            <div className="space-y-1.5">
              <input className={inputCls} placeholder={t("studio.AssignmentsPanel.name.or.email")} value={search} onChange={(e) => setSearch(e.target.value)} autoFocus />
              <ul className="max-h-48 divide-y divide-line overflow-y-auto rounded-md border border-line">
                {members.length === 0 && <li className="px-3 py-2 text-[12px] text-subtle">{t("studio.AssignmentsPanel.no.member.found")}</li>}
                {members.map((m) => (
                  <li key={m.email}>
                    <button
                      type="button"
                      onClick={() => setPicked(m)}
                      className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-[13px] hover:bg-page"
                    >
                      <Avatar name={m.name} color={m.color ?? undefined} size={22} />
                      <span className="flex-1 truncate text-ink">{m.name}</span>
                      <span className="truncate text-[11px] text-subtle">{m.demo ? t("studio.AssignmentsPanel.demo") : m.email}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Field>
        <Field label={t("studio.AssignmentsPanel.justification")} hint={t("studio.AssignmentsPanel.shown.in.the.award.log")}>
          <textarea className={textareaCls} rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button size="sm" onClick={submit} disabled={busy || !picked || !badgeId}>
            {busy ? <Loader2 size={13} className="animate-spin" /> : <UserCheck size={14} />} {t("studio.AssignmentsPanel.award")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function RevokeModal({ assignment, onClose, onDone }: { assignment: Assignment | null; onClose: () => void; onDone: () => void }) {
  const { t, lang } = useI18n();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setReason("");
    setError(null);
  }, [assignment]);

  const submit = async () => {
    if (!assignment) return;
    if (reason.trim().length < 5) {
      setError(t("studio.AssignmentsPanel.a.justification.of.at.least.5.characters.is"));
      return;
    }
    setBusy(true);
    try {
      await apiSend(`/api/studio/assignments/${assignment.id}/revoke`, "POST", { reason: reason.trim() });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("studio.AssignmentsPanel.failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={!!assignment} onClose={onClose}>
      <div className="space-y-3 p-5">
        <h3 className="font-display text-lg font-semibold text-ink">{t("studio.AssignmentsPanel.revoke.badge")}</h3>
        <p className="text-[13px] text-subtle">
          {t("studio.AssignmentsPanel.will.be.removed.from.it.won.t.be", { badgeName: assignment?.badgeName, userName: assignment?.userName })}
        </p>
        <Field label={t("studio.AssignmentsPanel.justification")}>
          <textarea className={textareaCls} rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
        </Field>
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button variant="danger" size="sm" onClick={submit} disabled={busy}>
            {busy ? <Loader2 size={13} className="animate-spin" /> : <Undo2 size={13} />} {t("studio.AssignmentsPanel.revoke")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
