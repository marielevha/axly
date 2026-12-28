"use client";
import { useListPage } from '@/lib/use-list-page';
import { PaginationControls } from './PaginationControls';
import type { Pagination } from '@/lib/pagination';
import { translate } from "@/lib/translations";
import { approveAnalyticsPrompt } from '@/lib/analytics-client';
import { isAnalyticsPublicPrompt } from '@/lib/analytics-policy';

import { scopedApiPath } from '@/lib/workspace-client';
import { useDismissiblePopover } from '@/lib/use-dismissible-popover';
import { ApiErrorNotice } from '@/components/axly/ApiErrorNotice';


import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Copy, Cpu, Signal, MessageCircle, Reply, Edit3, Trash2, Flag, Layers, History, Loader2, RotateCcw, Check } from "lucide-react";
import type { Prompt, Review, PromptComment, Notification } from "@/lib/types";
import { useI18n, tDifficulty, tModel, tVersionNote } from "@/lib/i18n";
import { formatDateValue, variableTypeMeta } from "@/components/axly/variableTypes";
import { AxlyMascot } from "@/components/axly/AxlyMascot";
import {
  Button, Card, StarRating, CopyButton, FavoriteButton, Tag, Avatar, timeAgo, Modal,
} from "@/components/axly/ui";
import { apiSend, useApi } from "@/lib/client";
import { cn } from "@/lib/utils";
import { PromptSharingTools } from '@/components/axly/PromptSharingTools';
import { useAppFeatures } from '@/components/axly/AppFeatures';
import { ReportButton } from '@/components/axly/ReportButton';

interface ReviewsPayload {
  reviews: Review[];
  distribution: number[];
  pagination?: Pagination;
}
interface CommentsPayload {
  comments: PromptComment[];
  pagination?: Pagination;
  totalComments?: number;
}
interface VersionsPayload {
  prompt: Prompt;
  versions: { versionNumber: number; body: string; note: string; createdAt: string; authorName: string }[];
}

const VAR_RE = /\{([a-zA-Z0-9_ -]+)\}/g;

function extractVars(body: string): string[] {
  const set = new Set<string>();
  for (const m of body.matchAll(VAR_RE)) set.add(m[1].trim());
  return Array.from(set);
}

export function PromptDetailView({
  promptId,
  onBack,
  signedIn,
  onSignIn,
  onTop3Celebration,
  meEmail,
  canModerate = false,
  onEdit,
  focus,
  initialPrompt,
}: {
  /** Zone to scroll to on open (from a notification). `nonce` makes repeated clicks work. */
  focus?: { target: "reviews" | "comments"; nonce: number } | null;
  promptId: string;
  initialPrompt?: Prompt | null;
  onBack: () => void;
  signedIn: boolean;
  onSignIn: () => void;
  onTop3Celebration: (n?: Notification) => void;
  meEmail: string | null;
  canModerate?: boolean;
  onEdit?: (prompt: Prompt) => void;
}) {
  const detail = useApi<VersionsPayload>(`/api/prompts/${promptId}`, [], initialPrompt ? { prompt: initialPrompt, versions: [] } : null);
  const [reviewsPage, setReviewsPage] = useListPage(`reviews:${promptId}`);
  const [commentsPage, setCommentsPage] = useListPage(`comments:${promptId}`);
  const reviewsApi = useApi<ReviewsPayload>(`/api/prompts/${promptId}/reviews?page=${reviewsPage}`);
  const commentsApi = useApi<CommentsPayload>(`/api/prompts/${promptId}/comments?page=${commentsPage}`);

  // Live updates: new reviews, comments and reactions appear without reloading the page.
  const refreshDetail = detail.refresh;
  const refreshReviews = reviewsApi.refresh;
  const refreshComments = commentsApi.refresh;
  useEffect(() => {
    if (!signedIn || typeof window === "undefined") return;
    const refreshAll = () => {
      refreshDetail();
      refreshReviews();
      refreshComments();
    };
    let source: EventSource | null = null;
    let first = true;
    if ("EventSource" in window) {
      source = new EventSource(scopedApiPath(`/api/prompts/${promptId}/stream`));
      source.addEventListener("change", refreshAll);
      // after a reconnection, catch up on anything missed while disconnected
      source.addEventListener("ready", () => {
        if (!first) refreshAll();
        first = false;
      });
    }
    // safety net if the live connection is cut, and when coming back to the tab
    const timer = window.setInterval(() => {
      if (!document.hidden) refreshAll();
    }, 60_000);
    const onVisible = () => {
      if (!document.hidden) refreshAll();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      source?.close();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [promptId, signedIn, refreshDetail, refreshReviews, refreshComments]);

  // Opened from a notification: scroll to the reviews or comments zone once the page has loaded.
  const [highlight, setHighlight] = useState<"reviews" | "comments" | null>(null);
  const handledFocus = useRef<number>(0);
  const ready = !detail.loading && !reviewsApi.loading && !commentsApi.loading && Boolean(detail.data?.prompt);
  useEffect(() => {
    if (!focus || !ready || handledFocus.current === focus.nonce) return;
    const raf = window.requestAnimationFrame(() => {
      handledFocus.current = focus.nonce;
      document
        .getElementById(focus.target === "reviews" ? "axly-reviews" : "axly-comments")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
      setHighlight(focus.target);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [focus, ready]);
  useEffect(() => {
    if (!highlight) return;
    const off = window.setTimeout(() => setHighlight(null), 2600);
    return () => window.clearTimeout(off);
  }, [highlight]);

  const [varValues, setVarValues] = useState<Record<string, string>>({});
  const [confirmDeletePrompt, setConfirmDeletePrompt] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [selectedVersion, setSelectedVersion] = useState<number | null>(null);
  const [copyCount, setCopyCount] = useState<number | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const prompt = detail.errorStatus === 404 || detail.errorStatus === 403 ? undefined : detail.data?.prompt;
  const analyticsPublic = !detail.loading && !detail.error && isAnalyticsPublicPrompt(prompt);
  useEffect(() => approveAnalyticsPrompt(promptId, analyticsPublic), [promptId, analyticsPublic]);
  const { t, lang } = useI18n();
  const { communityOnly } = useAppFeatures();
  const transient = (status: number | null) => status === 0 || (status ?? 0) >= 500;
  const snapshot = Boolean(initialPrompt && prompt);
  if (detail.error && detail.errorStatus !== 404 && !(snapshot && transient(detail.errorStatus))) return <ApiErrorNotice message={detail.error} onRetry={() => Promise.all([detail.reload(),reviewsApi.reload(),commentsApi.reload()])} />;
  if (prompt && (reviewsApi.error || commentsApi.error) && !snapshot) return <ApiErrorNotice message={reviewsApi.error || commentsApi.error} onRetry={() => Promise.all([detail.reload(),reviewsApi.reload(),commentsApi.reload()])} />;
  if (detail.loading) {
    return (
      <div className="flex items-center justify-center py-24 text-subtle">
        <Loader2 className="animate-spin" size={22} />
      </div>
    );
  }
  if (!prompt) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <AxlyMascot variant="sleep" size={88} />
        <p className="mt-3 font-display font-semibold text-ink">{t("PromptDetail.this.prompt.could.not.be.found")}</p>
        <Button className="mt-4" variant="outline" onClick={onBack}>
          <ArrowLeft size={15} /> {t("PromptDetail.back.to.the.hub")}
        </Button>
      </div>
    );
  }

  const isOwn = meEmail !== null && prompt.authorEmail === meEmail;

  const shownCopies = copyCount ?? prompt.copyCount;
  const versions = detail.data?.versions ?? [];
  const latestNumber = versions[0]?.versionNumber ?? null;
  // Version choisie par le visiteur (null = version actuelle du prompt)
  const viewedVersion =
    selectedVersion !== null && selectedVersion !== latestNumber
      ? versions.find((v) => v.versionNumber === selectedVersion) ?? null
      : null;
  const shownBody = viewedVersion ? viewedVersion.body : prompt.body;
  const shownVariables = viewedVersion ? extractVars(viewedVersion.body) : prompt.variables;

  // Remplace chaque {variable} par la valeur saisie (les vides restent en l'état)
  const filledBody = shownVariables.reduce<string>(
    (body, v) => {
      const raw = (varValues[v] ?? "").trim();
      const val = raw && prompt.variableTypes?.[v] === "date" ? formatDateValue(raw, lang) : raw;
      return val ? body.split(`{${v}}`).join(val) : body;
    },
    shownBody,
  );
  const filledCount = shownVariables.filter((v) => (varValues[v] ?? "").trim() !== "").length;

  async function restoreVersion() {
    if (!viewedVersion) return;
    setRestoring(true);
    setRestoreError(null);
    try {
      await apiSend(`/api/prompts/${prompt!.id}`, "PATCH", {
        revision: prompt!.revision,
        body: viewedVersion.body,
        versionNote: t("PromptDetail.restored.v", { versionNumber: viewedVersion.versionNumber }),
      });
      setSelectedVersion(null);
      detail.reload();
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : t("PromptDetail.could.not.restore.this.version"));
    } finally {
      setRestoring(false);
    }
  }

  async function deletePrompt() {
    setDeleting(true);
    try {
      await apiSend(`/api/prompts/${prompt!.id}`, "DELETE");
      onBack();
    } catch { /* apiSend displays the failure; keep the prompt on screen. */
    } finally {
      setDeleting(false);
      setConfirmDeletePrompt(false);
    }
  }

  return (
    <div className="space-y-5 anim-fade-up">
      {(detail.error || reviewsApi.error || commentsApi.error) && <ApiErrorNotice message={detail.error || reviewsApi.error || commentsApi.error} onRetry={() => Promise.all([detail.reload(),reviewsApi.reload(),commentsApi.reload()])} />}
      {!communityOnly && <PromptSharingTools key={prompt.id} prompt={prompt} isOwn={isOwn} />}
      <button
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm text-subtle hover:text-brand cursor-pointer transition-colors"
      >
        <ArrowLeft size={15} /> {t("common.back")}
      </button>

      <Card className="overflow-hidden">
        {/* header */}
        <div className="axly-grid-bg border-b border-line p-5 md:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand">
              {prompt.categoryName}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] text-subtle"><Cpu size={11} /> {tModel(prompt.aiModel)}</span>
            <span className="inline-flex items-center gap-1 text-[11px] text-subtle"><Signal size={11} /> {tDifficulty(prompt.difficulty)}</span>
            {prompt.tags.map((t) => <Tag key={t}>#{t}</Tag>)}
          </div>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-ink md:text-[28px]">
                {prompt.title}
              </h1>
              <p className="mt-1 max-w-2xl text-sm text-subtle">{prompt.description}</p>
              <div className="mt-2 flex items-center gap-2 text-xs text-subtle">
                <Avatar name={prompt.authorName} size={22} />
                <span className="font-medium text-ink">{prompt.authorName}</span>
                <span>· {timeAgo(prompt.createdAt)}</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!isOwn && prompt.status==='published' && prompt.visibility==='team' && <ReportButton kind="prompt" id={prompt.id} signedIn={signedIn} onSignIn={onSignIn}/>}
              {(isOwn || canModerate) && onEdit && (
                <Button variant="outline" size="md" onClick={() => onEdit(prompt)}>
                  <Edit3 size={14} /> {t("common.edit")}
                </Button>
              )}
              {(isOwn || canModerate) &&
                (confirmDeletePrompt ? (
                  <Button variant="danger" size="md" onClick={deletePrompt} disabled={deleting}>
                    {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                    {t("PromptDetail.confirm")}
                  </Button>
                ) : (
                  <Button variant="outline" size="md" onClick={() => setConfirmDeletePrompt(true)}>
                    <Trash2 size={14} /> {t("common.delete")}
                  </Button>
                ))}
              <FavoriteButton
                promptId={prompt.id}
                active={prompt.isFavorite}
                signedIn={signedIn}
                onSignIn={onSignIn}
                onChange={() => detail.refresh()}
              />
              <span
                key={shownCopies}
                aria-live="polite"
                className="inline-flex items-center gap-1 rounded-full border border-line bg-panel px-2.5 py-1 text-xs font-medium tabular-nums text-subtle motion-safe:animate-[axly-fade-up_0.3s_ease-out_both]"
              >
                <Copy size={12} className="text-brand" />
                {shownCopies === 0
                  ? t("PromptDetail.be.the.first.to.copy.it")
                  : t("PromptDetail.already", { shownCopies: shownCopies })}
              </span>
              <CopyButton
                analyticsPublic={analyticsPublic}
                text={filledBody}
                promptId={prompt.id}
                size="md"
                onCopied={(n) => setCopyCount(n ?? shownCopies + 1)}
              />
            </div>
          </div>
        </div>

        {/* body + variables */}
        <div className="grid gap-0 md:grid-cols-[1fr_260px]">
          <div className="border-line p-5 md:border-r">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="text-[12px] font-semibold uppercase tracking-wide text-subtle">{t("PromptDetail.prompt")}</h2>
              {filledCount > 0 && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-brand">
                  <Check size={12} />
                  {t("PromptDetail.filled.preview")}
                </span>
              )}
            </div>
            {viewedVersion && (
              <div className="mb-3 rounded-lg border border-brand/30 bg-brand/10 p-3 text-xs text-ink">
                <p className="flex items-start gap-1.5 font-medium">
                  <History size={13} className="mt-0.5 shrink-0 text-brand" />
                  <span>
                    {t("PromptDetail.you.are.using.v.the.copy.below.uses", { versionNumber: viewedVersion.versionNumber })}
                  </span>
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => setSelectedVersion(null)}>
                    {t("PromptDetail.back.to.the.current.version")}
                  </Button>
                  {(isOwn || canModerate) && (
                    <Button size="sm" onClick={restoreVersion} disabled={restoring}>
                      {restoring ? <Loader2 size={13} className="animate-spin" /> : <RotateCcw size={13} />}
                      {t("PromptDetail.restore.as.current.version")}
                    </Button>
                  )}
                </div>
                {restoreError && <p className="mt-2 text-[#B42318]">{restoreError}</p>}
              </div>
            )}
            <pre className="whitespace-pre-wrap break-words rounded-lg border border-line bg-page p-4 font-mono text-[13px] leading-relaxed text-ink">
              {filledBody}
            </pre>
          </div>
          <div className="space-y-5 p-5">
            <div>
              <h3 className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-subtle">
                <Layers size={13} className="text-brand" /> {t("PromptDetail.variables")}
              </h3>
              {shownVariables.length > 0 ? (
                <div className="space-y-3">
                  <p className="text-xs leading-relaxed text-subtle">
                    {t("PromptDetail.fill.in.each.variable.then.copy.the.completed")}
                  </p>
                  <div className="space-y-2.5">
                    {shownVariables.map((v) => {
                      const type = prompt.variableTypes?.[v] ?? "text";
                      const choices = type === "choice" ? prompt.variableOptions?.[v] ?? [] : [];
                      const meta = variableTypeMeta(type);
                      const value = varValues[v] ?? "";
                      const setValue = (val: string) => setVarValues((prev) => ({ ...prev, [v]: val }));
                      const fieldCls =
                        "w-full rounded-md border border-line bg-panel px-2.5 text-[13px] text-ink placeholder:text-subtle/60 focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand/30";
                      return (
                        <label key={v} className="block">
                          <span className="mb-1 flex items-center justify-between gap-2">
                            <span className="truncate font-mono text-[11px] font-medium text-brand" title={`{${v}}`}>
                              {"{"}{v}{"}"}
                            </span>
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[var(--axly-elevated)] px-1.5 py-0.5 text-[10px] font-semibold text-subtle">
                              <meta.icon size={9} />
                              {(lang === "fr" ? meta.fr : meta.en)}
                            </span>
                          </span>
                          {type === "longtext" ? (
                            <textarea
                              value={value}
                              onChange={(e) => setValue(e.target.value)}
                              rows={4}
                              placeholder={t("PromptDetail.paste.or.write.your.text")}
                              className={cn(fieldCls, "min-h-[88px] resize-y py-2 leading-relaxed")}
                            />
                          ) : type === "choice" && choices.length > 0 ? (
                            <select value={value} onChange={(e) => setValue(e.target.value)} className={cn(fieldCls, "h-9 cursor-pointer")}>
                              <option value="">{t("PromptDetail.choose")}</option>
                              {choices.map((c) => (
                                <option key={c} value={c}>{c}</option>
                              ))}
                            </select>
                          ) : type === "date" ? (
                            <input type="date" value={value} onChange={(e) => setValue(e.target.value)} className={cn(fieldCls, "h-9 cursor-pointer tabular-nums")} />
                          ) : type === "number" ? (
                            <input
                              type="number"
                              inputMode="decimal"
                              step="any"
                              value={value}
                              onChange={(e) => setValue(e.target.value)}
                              placeholder={t("PromptDetail.e.g.3")}
                              className={cn(fieldCls, "h-9 tabular-nums")}
                            />
                          ) : (
                            <input
                              type="text"
                              value={value}
                              onChange={(e) => setValue(e.target.value)}
                              placeholder={t("PromptDetail.your.text")}
                              className={cn(fieldCls, "h-9")}
                            />
                          )}
                        </label>
                      );
                    })}
                  </div>
                  {filledCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setVarValues({})}
                      className="inline-flex items-center gap-1 text-[11px] text-subtle hover:text-brand"
                    >
                      <RotateCcw size={11} /> {t("PromptDetail.reset")}
                    </button>
                  )}
                </div>
              ) : (
                <p className="text-xs text-subtle">{t("PromptDetail.no.variables.ready.to.use.as.is")}</p>
              )}
            </div>
            <div>
              <h3 className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-subtle">
                <History size={13} className="text-brand" /> {t("PromptDetail.versions")}
              </h3>
              <div className="space-y-1.5">
                {versions.map((v) => {
                  const isLatest = v.versionNumber === latestNumber;
                  const active = isLatest ? viewedVersion === null : viewedVersion?.versionNumber === v.versionNumber;
                  return (
                    <button
                      key={v.versionNumber}
                      type="button"
                      onClick={() => setSelectedVersion(isLatest ? null : v.versionNumber)}
                      aria-pressed={active}
                      className={cn(
                        "block w-full cursor-pointer rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
                        active ? "border-brand bg-brand/10" : "border-line hover:border-brand/40",
                      )}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-ink">v{v.versionNumber}</span>
                        <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-semibold", isLatest ? "bg-brand/10 text-brand" : "text-subtle")}>
                          {isLatest ? t("PromptDetail.current") : active ? t("PromptDetail.in.use") : t("PromptDetail.use")}
                        </span>
                      </span>
                      <span className="block text-subtle">{tVersionNote(v.note)} · {timeAgo(v.createdAt)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* Comments */}
        <div
          id="axly-comments"
          className={cn(
            "min-w-0 scroll-mt-24 rounded-2xl transition-shadow duration-500",
            highlight === "comments" && "ring-2 ring-brand/60",
          )}
        >
          <CommentsSection
            promptId={promptId}
            initial={commentsApi.data?.comments ?? []}
            pagination={commentsApi.data?.pagination}
            totalComments={commentsApi.data?.totalComments}
            onPage={setCommentsPage}
            signedIn={signedIn}
            onSignIn={onSignIn}
            meEmail={meEmail}
            canModerate={canModerate}
            onRemoved={commentsApi.refresh}
          />
          {commentsApi.error && <ApiErrorNotice message={commentsApi.error} onRetry={commentsApi.reload} />}
          <PaginationControls pagination={commentsApi.data?.pagination} label={t("PromptDetail.discussion")} onPage={setCommentsPage} loading={commentsApi.loading} />
        </div>

        {/* Reviews */}
        <div
          id="axly-reviews"
          className={cn(
            "min-w-0 scroll-mt-24 self-start rounded-2xl transition-shadow duration-500",
            highlight === "reviews" && "ring-2 ring-brand/60",
          )}
        >
          <ReviewsSection
            prompt={prompt}
            payload={reviewsApi.data}
            signedIn={signedIn}
            onSignIn={onSignIn}
            isOwn={isOwn}
            onRated={async (top3Reached) => {
              await Promise.all([reviewsApi.refresh(), detail.refresh()]);
              if (top3Reached) onTop3Celebration();
            }}
          />
          {reviewsApi.error && <ApiErrorNotice message={reviewsApi.error} onRetry={reviewsApi.reload} />}
          <PaginationControls pagination={reviewsApi.data?.pagination} label={t("PromptDetail.reviews")} onPage={setReviewsPage} loading={reviewsApi.loading} />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Reviews
// ---------------------------------------------------------------------------
function ReviewsSection({
  prompt,
  payload,
  signedIn,
  onSignIn,
  isOwn,
  onRated,
}: {
  prompt: Prompt;
  payload: ReviewsPayload | null;
  signedIn: boolean;
  onSignIn: () => void;
  isOwn: boolean;
  onRated: (top3Reached: boolean) => void | Promise<void>;
}) {
  const [myRating, setMyRating] = useState<number>(prompt.myRating ?? 0);
  const [myComment, setMyComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { t, lang } = useI18n();
  const dist = payload?.distribution ?? [0, 0, 0, 0, 0];
  const totalReviews = dist.reduce((a, b) => a + b, 0);

  async function submit() {
    if (myRating < 1) {
      setError(t("PromptDetail.pick.a.star.rating.first"));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiSend<{ top3Reached: boolean }>(
        `/api/prompts/${prompt.id}/reviews`,
        "POST",
        { rating: myRating, comment: myComment },
      );
      setMyComment("");
      await onRated(res.top3Reached);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("PromptDetail.could.not.save.your.review"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="h-fit p-5">
      <h2 className="font-display text-base font-semibold text-ink">
        {t("PromptDetail.reviews")} <span className="text-sm font-normal text-subtle">({totalReviews})</span>
      </h2>

      {/* rating input */}
      {isOwn ? (
        <p className="mt-3 rounded-lg border border-line bg-page px-3 py-2.5 text-[13px] text-subtle">
          {t("PromptDetail.this.is.your.prompt.reviewers.rate.it.you")}
        </p>
      ) : signedIn ? (
        <div className="mt-3 rounded-lg border border-line bg-page p-3.5">
          <p className="text-[13px] font-medium text-ink">
            {prompt.myRating ? t("PromptDetail.update.your.review") : t("PromptDetail.rate.this.prompt")}
          </p>
          <div className="mt-2">
            <StarRating value={myRating} size={22} interactive onRate={setMyRating} />
          </div>
          <textarea
            value={myComment}
            onChange={(e) => setMyComment(e.target.value)}
            placeholder={t("PromptDetail.what.worked.what.could.be.better.optional")}
            rows={2}
            maxLength={600}
            className="input mt-2.5 text-[13px]"
          />
          <div className="mt-2 flex items-center justify-between">
            <Button size="sm" onClick={submit} disabled={submitting}>
              {submitting ? <Loader2 size={13} className="animate-spin" /> : null}
              {prompt.myRating ? t("PromptDetail.update.review") : t("PromptDetail.submit.review")}
            </Button>
            {error && <span className="text-xs text-bad">{error}</span>}
          </div>
        </div>
      ) : (
        <Button className="mt-3 w-full" variant="outline" onClick={onSignIn}>
          {t("PromptDetail.sign.in.to.review.this.prompt")}
        </Button>
      )}

      {/* distribution */}
      {totalReviews > 0 && (
        <div className="mt-4 space-y-1">
          {[5, 4, 3, 2, 1].map((star) => {
            const n = dist[star - 1];
            const pct = totalReviews > 0 ? (n / totalReviews) * 100 : 0;
            return (
              <div key={star} className="flex items-center gap-2 text-[11px] text-subtle">
                <span className="w-3 tabular-nums">{star}</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--axly-elevated)]">
                  <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
                </div>
                <span className="w-4 text-right tabular-nums">{n}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* review list */}
      <div className="mt-4 space-y-3">
        {(payload?.reviews ?? []).length === 0 && (
          <p className="text-xs text-subtle">{t("PromptDetail.no.written.reviews.yet.be.the.first.to")}</p>
        )}
        {(payload?.reviews ?? []).map((r) => (
          <div key={r.id} className="border-t border-line pt-3 first:border-0 first:pt-0">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-[13px]">
                <Avatar name={r.userName} size={20} />
                <span className="font-medium text-ink">{r.userName}</span>
              </span>
              <StarRating value={r.rating} size={12} />
            </div>
            {r.comment && <p className="mt-1.5 text-[13px] leading-relaxed text-subtle">{r.comment}</p>}
          </div>
        ))}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Comments (threaded)
// ---------------------------------------------------------------------------
function CommentsSection({
  promptId,
  initial, pagination, totalComments, onPage,
  signedIn,
  onSignIn,
  meEmail,
  canModerate = false,
  onRemoved,
}: {
  promptId: string;
  initial: PromptComment[];
  pagination?: Pagination; totalComments?: number; onPage:(page:number)=>void;
  signedIn: boolean;
  onSignIn: () => void;
  meEmail: string | null;
  canModerate?: boolean;
  onRemoved: () => void;
}) {
  const [comments, setComments] = useState<PromptComment[]>(initial);
  // sync when refetched
  const [synced, setSynced] = useState("");
  useEffect_sync(initial, synced, setSynced, setComments);

  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { t, lang } = useI18n();

  /** Posts a comment (parentId null) or a reply. Resolves to an error message, or null on success. */
  async function post(body: string, parentId: string | null): Promise<string | null> {
    if (!body.trim()) return null;
    try {
      const res = await apiSend<{ comments: PromptComment[]; pagination?: Pagination }>(
        `/api/prompts/${promptId}/comments?page=${parentId ? pagination?.page ?? 1 : 1000000}`,
        "POST",
        { body, parentId },
      );
      if (res.pagination) onPage(res.pagination.page);
      setComments(res.comments);
      onRemoved();
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : t("PromptDetail.could.not.post.the.comment");
    }
  }

  async function submitRoot() {
    setSending(true);
    setError(null);
    const err = await post(draft, null);
    if (err) setError(err);
    else setDraft("");
    setSending(false);
  }

  return (
    <Card className="p-5">
      <h2 className="flex items-center gap-2 font-display text-base font-semibold text-ink">
        <MessageCircle size={16} className="text-brand" />
        {t("PromptDetail.discussion")} <span className="text-sm font-normal text-subtle">({totalComments ?? countAll(comments)})</span>
      </h2>

      {signedIn ? (
        <div className="mt-3">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t("PromptDetail.share.feedback.suggest.an.improvement.mention.someone")}
            rows={3}
            maxLength={1500}
            className="input text-[13px]"
          />
          <div className="mt-2 flex items-center justify-between">
            <Button size="sm" onClick={submitRoot} disabled={sending || !draft.trim()}>
              {sending ? <Loader2 size={13} className="animate-spin" /> : null}
              {t("PromptDetail.comment")}
            </Button>
            {error && <span className="text-xs text-bad">{error}</span>}
          </div>
        </div>
      ) : (
        <Button className="mt-3" variant="outline" onClick={onSignIn}>
          {t("PromptDetail.sign.in.to.join.the.discussion")}
        </Button>
      )}

      <div className="mt-5 space-y-4">
        {comments.length === 0 && (
          <p className="text-xs text-subtle">{t("PromptDetail.no.comments.yet.start.the.conversation")}</p>
        )}
        {comments.map((c) => (
          <CommentNode
            key={c.id}
            comment={c}
            promptId={promptId}
            meEmail={meEmail}
            onSet={(next) => setComments(next)}
            all={comments}
            replyingTo={replyTo}
            onToggleReply={(cid) => setReplyTo((cur) => (cur === cid ? null : cid))}
            onPostReply={async (text, parentId) => {
              const err = await post(text, parentId);
              if (!err) setReplyTo(null);
              return err;
            }}
            onRemoved={onRemoved}
            canModerate={canModerate}
            signedIn={signedIn}
          />
        ))}
      </div>
    </Card>
  );
}

// small helper to sync refetched comments without extra deps
function useEffect_sync(
  initial: PromptComment[],
  synced: string,
  setSynced: (s: string) => void,
  setComments: (c: PromptComment[]) => void,
) {
  const snapshot = JSON.stringify(initial);
  if (snapshot !== synced) {
    setSynced(snapshot);
    setComments(initial);
  }
}

function countAll(list: PromptComment[]): number {
  return list.reduce((acc, c) => acc + 1 + countAll(c.replies ?? []), 0);
}

function CommentNode({
  comment,
  all,
  promptId,
  meEmail,
  onSet,
  replyingTo,
  onToggleReply,
  onPostReply,
  onRemoved,
  canModerate = false,
  signedIn,
  depth = 0,
}: {
  comment: PromptComment;
  all: PromptComment[];
  promptId: string;
  meEmail: string | null;
  onSet: (next: PromptComment[]) => void;
  replyingTo: string | null;
  onToggleReply: (id: string) => void;
  onPostReply: (body: string, parentId: string) => Promise<string | null>;
  onRemoved: () => void;
  canModerate?: boolean;
  signedIn: boolean;
  depth?: number;
}) {
  const [editing, setEditing] = useState(false);
  const [editBody, setEditBody] = useState(comment.body);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { t, lang } = useI18n();

  const REACTIONS = ["👏", "🔥", "💡", "❤️", "😄"];

  async function react(emoji: string) {
    try {
      await apiSend(`/api/comments/${comment.id}/react`, "POST", { emoji });
      onRemoved();
    } catch {
      /* ignore */
    }
  }

  async function saveEdit() {
    if (!editBody.trim()) return;
    try {
    await apiSend(`/api/comments/${comment.id}`, "PATCH", { body: editBody });
    setEditing(false);
    onRemoved();
    } catch { /* Failed writes are announced by apiSend. */ }
  }

  async function remove() {
    try {
    await apiSend(`/api/comments/${comment.id}`, "DELETE");
    onRemoved();
    } catch { /* Keep the comment visible on failure. */ }
  }

  return (
    <div className={cn("space-y-2", depth > 0 && "border-l border-line pl-4")}>
      <div className="group">
        <div className="flex items-start gap-2.5">
          <Avatar name={comment.authorName} size={26} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 text-[13px]">
              <span className="font-medium text-ink">{comment.authorName}</span>
              <span className="text-[11px] text-subtle">{timeAgo(comment.createdAt)}</span>
              {comment.editedAt && <span className="text-[10px] text-subtle/70">({t("PromptDetail.edited")})</span>}
            </div>
            {editing ? (
              <div className="mt-1.5">
                <textarea
                  value={editBody}
                  onChange={(e) => setEditBody(e.target.value)}
                  rows={2}
                  className="input text-[13px]"
                />
                <div className="mt-1.5 flex gap-1.5">
                  <Button size="sm" onClick={saveEdit}>{t("common.save")}</Button>
                  <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>{t("common.cancel")}</Button>
                </div>
              </div>
            ) : (
              <p className="mt-0.5 whitespace-pre-wrap break-words text-[13.5px] leading-relaxed text-ink/90">
                {renderBody(comment.body, comment.mentions)}
              </p>
            )}

            {/* reactions */}
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              {comment.reactions.map((r) => (
                <button
                  key={r.emoji}
                  onClick={() => react(r.emoji)}
                  disabled={!signedIn}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] cursor-pointer transition-colors",
                    r.mine
                      ? "border-brand/50 bg-brand/10 text-brand"
                      : "border-line text-subtle hover:border-brand/40",
                  )}
                >
                  {r.emoji} <span className="tabular-nums">{r.count}</span>
                </button>
              ))}
              <ReactionPicker onPick={react} disabled={!signedIn} />
            </div>

            {/* actions */}
            <div className="mt-1 flex items-center gap-3 text-[11px] text-subtle">
              <button onClick={() => onToggleReply(comment.id)} disabled={!signedIn} className="inline-flex items-center gap-1 hover:text-brand cursor-pointer disabled:opacity-50">
                <Reply size={11} /> {t("PromptDetail.reply")}
              </button>
              {comment.isMine && meEmail && (
                  <button onClick={() => setEditing(true)} className="inline-flex items-center gap-1 hover:text-brand cursor-pointer">
                    <Edit3 size={11} /> {t("common.edit")}
                  </button>
              )}
              {(comment.isMine || canModerate) && meEmail && (
                <>
                  {confirmDelete ? (
                    <span className="inline-flex items-center gap-1.5">
                      <button onClick={remove} className="text-bad font-medium cursor-pointer">{t("PromptDetail.confirm.delete")}</button>
                      <button onClick={() => setConfirmDelete(false)} className="cursor-pointer">{t("PromptDetail.no")}</button>
                    </span>
                  ) : (
                    <button onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-1 hover:text-bad cursor-pointer">
                      <Trash2 size={11} /> {t("common.delete")}
                    </button>
                  )}
                </>
              )}
              {!comment.isMine && <ReportButton kind="comment" id={comment.id} signedIn={signedIn}/>}
            </div>

            {/* inline reply form, right under the comment being answered */}
            {signedIn && replyingTo === comment.id && (
              <ReplyForm
                authorName={comment.authorName}
                onCancel={() => onToggleReply(comment.id)}
                onSubmit={(text) => onPostReply(text, comment.id)}
              />
            )}
          </div>
        </div>
      </div>

      {/* replies */}
      {(comment.replies ?? []).length > 0 && (
        <div className="space-y-3">
          {comment.replies.map((r) => (
            <CommentNode
              key={r.id}
              comment={r}
              all={all}
              promptId={promptId}
              meEmail={meEmail}
              onSet={onSet}
              replyingTo={replyingTo}
              onToggleReply={onToggleReply}
              onPostReply={onPostReply}
              onRemoved={onRemoved}
              canModerate={canModerate}
              signedIn={signedIn}
              depth={depth + 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ReplyForm({
  authorName,
  onCancel,
  onSubmit,
}: {
  authorName: string;
  onCancel: () => void;
  onSubmit: (body: string) => Promise<string | null>;
}) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { t, lang } = useI18n();

  async function send() {
    if (!text.trim() || sending) return;
    setSending(true);
    setError(null);
    const err = await onSubmit(text);
    if (err) {
      setError(err);
      setSending(false);
    }
    // on success the form is unmounted by the parent
  }

  return (
    <div className="mt-2 rounded-lg border border-line bg-page/60 p-2.5">
      <textarea
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
        }}
        placeholder={t("PromptDetail.reply.to", { authorName: authorName })}
        rows={2}
        maxLength={1500}
        className="input text-[13px]"
      />
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <Button size="sm" onClick={send} disabled={sending || !text.trim()}>
          {sending ? <Loader2 size={13} className="animate-spin" /> : null}
          {t("PromptDetail.reply")}
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>{t("common.cancel")}</Button>
        {error && <span className="text-xs text-bad">{error}</span>}
      </div>
    </div>
  );
}

function ReactionPicker({ onPick, disabled }: { onPick: (emoji: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useDismissiblePopover<HTMLSpanElement>(open, () => setOpen(false));
  const { t, lang } = useI18n();
  const EMOJIS = ["👏", "🔥", "💡", "❤️", "😄"];
  return (
    <span ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        disabled={disabled}
        className="rounded-full border border-dashed border-line px-2 py-0.5 text-[11px] text-subtle hover:border-brand/40 hover:text-brand cursor-pointer disabled:opacity-50"
      >
        + {t("PromptDetail.react")}
      </button>
      {open && (
        <span className="absolute left-0 top-6 z-10 flex gap-1 rounded-lg border border-line bg-panel px-2 py-1.5 shadow-md">
          {EMOJIS.map((e) => (
            <button
              key={e}
              onClick={() => {
                onPick(e);
                setOpen(false);
              }}
              className="cursor-pointer rounded px-1 text-sm transition-transform hover:scale-125"
            >
              {e}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}

function renderBody(body: string, mentions: string[]): React.ReactNode {
  if (mentions.length === 0) return body;
  const parts = body.split(new RegExp(`(@(?:${mentions.map(escapeRe).join("|")}))`, "g"));
  return parts.map((p, i) =>
    p.startsWith("@") && mentions.includes(p.slice(1)) ? (
      <span key={i} className="font-medium text-brand">{p}</span>
    ) : (
      p
    ),
  );
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&");
}
