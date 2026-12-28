"use client";
import { translate } from "@/lib/translations";


import { useState } from "react";
import { Eye, Cpu, Signal } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Prompt } from "@/lib/types";
import { useI18n, tDifficulty, tModel } from "@/lib/i18n";
import { Card, StarRating, CopyButton, FavoriteButton, Avatar, timeAgo } from "@/components/axly/ui";
import { PromptLink } from '@/components/axly/PromptLink';
import { FittedTags } from "@/components/axly/FittedTags";
import { isAnalyticsPublicPrompt } from '@/lib/analytics-policy';

export function PromptCard({
  prompt,
  onOpen,
  onFavorite,
  signedIn,
  onSignIn,
  maxTags,
}: {
  maxTags?: number;
  prompt: Prompt;
  onOpen: (id: string) => void;
  onFavorite?: (id: string, active: boolean) => void;
  signedIn: boolean;
  onSignIn?: () => void;
}) {
  const [fav, setFav] = useState(prompt.isFavorite);
  const [copies, setCopies] = useState(prompt.copyCount);
  const { t, lang } = useI18n();

  return (
    <Card
      className="group flex h-full cursor-pointer flex-col gap-3 p-4 hover:border-brand/40 hover:shadow-glow-sm"
      onClick={() => onOpen(prompt.id)}
    >
      <div className="flex h-8 items-center justify-between gap-2">
        <div className="flex min-w-0 flex-nowrap items-center gap-1.5">
          <span className="max-w-[55%] shrink-0 truncate rounded-md bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand">
            {prompt.categoryName}
          </span>
          <span className="inline-flex min-w-0 items-center gap-1 text-[11px] text-subtle">
            <Cpu size={11} className="shrink-0" />
            <span className="truncate">{tModel(prompt.aiModel)}</span>
          </span>
        </div>
        <FavoriteButton
          promptId={prompt.id}
          active={fav}
          signedIn={signedIn}
          onSignIn={onSignIn}
          onChange={(a) => {
            setFav(a);
            onFavorite?.(prompt.id, a);
          }}
        />
      </div>

      <div>
        <h3 className="line-clamp-2 min-h-[2.6rem] font-display text-[15px] font-semibold leading-snug text-ink group-hover:text-brand transition-colors">
          <PromptLink promptId={prompt.id} onOpen={onOpen}>{prompt.title}</PromptLink>
        </h3>
        <p className="mt-1 line-clamp-2 min-h-[2.65rem] text-[13px] leading-relaxed text-subtle">
          {prompt.description}
        </p>
      </div>

      {/* Une seule ligne de tags : le maximum qui tient dans la largeur, puis « +N » pour les autres. */}
      <FittedTags tags={maxTags ? prompt.tags.slice(0, maxTags) : prompt.tags} />

      <div className="mt-auto space-y-2.5 pt-1">
        <div className="flex h-5 items-center justify-between gap-2 text-xs text-subtle">
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <Avatar name={prompt.authorName} size={20} />
            <span className="truncate">
              {prompt.authorName.split(" ")[0]} · {timeAgo(prompt.createdAt)}
            </span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1">
            <Signal size={12} /> {tDifficulty(prompt.difficulty)}
          </span>
        </div>

        <div className="border-t border-line pt-3">
          <div className="flex items-center justify-between gap-2">
            <StarRating value={prompt.avgRating} count={prompt.reviewCount} />
            <span className="inline-flex shrink-0 items-center gap-1 text-xs text-subtle tabular-nums">
              {copies} {t("AnalyticsView.copies")}
            </span>
          </div>
          <div className="mt-2.5 flex items-center gap-2">
            <CopyButton
              analyticsPublic={isAnalyticsPublicPrompt(prompt)}
              text={prompt.body}
              promptId={prompt.id}
              onCopied={(n) => n !== undefined && setCopies(n)}
              className="w-full"
              label={t("PromptCard.copy")}
            />
            <PromptLink
              promptId={prompt.id}
              onOpen={onOpen}
              className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-brand px-3 text-[13px] font-medium text-white hover:brightness-110 cursor-pointer transition-all"
            >
              <Eye size={14} /> {t("PromptCard.view")}
            </PromptLink>
          </div>
        </div>
      </div>
    </Card>
  );
}

/** Compact row variant for lists */
export function PromptRow({
  prompt,
  onOpen,
}: {
  prompt: Prompt;
  onOpen: (id: string) => void;
}) {
  const [copies, setCopies] = useState(prompt.copyCount);
  const { t, lang } = useI18n();
  return (
    <div
      onClick={() => onOpen(prompt.id)}
      className="grid w-full cursor-pointer grid-cols-[1fr_auto] items-center gap-3 border-b border-line px-4 py-3 text-left transition-colors hover:bg-[var(--axly-elevated)] md:grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)_minmax(0,1.1fr)_auto]"
    >
      <div className="min-w-0">
        <p className="truncate font-medium text-ink"><PromptLink promptId={prompt.id} onOpen={onOpen}>{prompt.title}</PromptLink></p>
        <p className="mt-0.5 truncate text-xs text-subtle">{prompt.description}</p>
      </div>
      <div className="hidden md:flex items-center gap-2 text-xs text-subtle">
        <Avatar name={prompt.authorName} size={20} />
        <span className="truncate">{prompt.authorName}</span>
      </div>
      <div className="hidden md:block text-xs text-subtle">
        {prompt.categoryName} · {tModel(prompt.aiModel)}
      </div>
      <div className="flex items-center gap-3">
        <StarRating value={prompt.avgRating} count={prompt.reviewCount} />
        <span className="hidden md:inline text-xs tabular-nums text-subtle">
          {copies} {t("AnalyticsView.copies")}
        </span>
        <CopyButton analyticsPublic={isAnalyticsPublicPrompt(prompt)} text={prompt.body} promptId={prompt.id} size="sm" label={translate(lang, "components.axly.PromptCard.message")} onCopied={(n) => n !== undefined && setCopies(n)} />
      </div>
    </div>
  );
}

/** Category chip grid */
export function CategoryPill({
  name,
  icon: Icon,
  count,
  active,
  onClick,
  href,
}: {
  href?: string;
  name: string;
  icon: React.ElementType;
  count: number;
  active?: boolean;
  onClick?: () => void;
}) {
  const Element = href ? 'a' : 'button';
  return (
    <Element
      href={href}
      onClick={event => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; if(href)event.preventDefault(); onClick?.(); }}
      className={cn(
        "inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-[13px] font-medium transition-all cursor-pointer",
        active
          ? "border-brand bg-brand/10 text-brand"
          : "border-line bg-panel text-subtle hover:border-brand/40 hover:text-ink",
      )}
    >
      <Icon size={15} />
      {name}
      <span className="rounded-full bg-[var(--axly-elevated)] px-1.5 py-0.5 text-[10px] tabular-nums">
        {count}
      </span>
    </Element>
  );
}
