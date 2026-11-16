"use client";

import { Trophy, Medal, Award, Crown, Eye, Copy as CopyIcon } from "lucide-react";
import type { Prompt } from "@/lib/types";
import { useI18n } from "@/lib/i18n";
import { AxlyMascot } from "@/components/axly/AxlyMascot";
import { StarRating, Card, Button, Avatar } from "@/components/axly/ui";
import { cn } from "@/lib/utils";

/**
 * The Top 3 podium. 1st place is larger, centered on mobile-first layout.
 * Accents: gold / silver / bronze.
 */
export function Podium({
  top,
  onOpen,
}: {
  top: { rank: number; prompt: Prompt }[];
  onOpen: (id: string) => void;
}) {
  const { t } = useI18n();
  if (top.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-line py-12 text-center">
        <AxlyMascot variant="sleep" size={88} className="anim-float" />
        <p className="font-display font-semibold text-ink">{t("Pas encore de prompts sur le podium", "No prompts on the podium yet")}</p>
        <p className="max-w-sm text-sm text-subtle">
          {t(
            "Les prompts doivent cumuler au moins 3 avis pour se qualifier. Notez-en quelques-uns pour couronner les premiers champions !",
            "Prompts need at least 3 reviews to qualify. Review a few to crown the first champions!",
          )}
        </p>
      </div>
    );
  }

  const [first, second, third] = top;

  return (
    <div className="relative">
      {/* celebratory mascot peeking over the podium */}
      <div className="pointer-events-none absolute -top-10 right-2 hidden lg:block">
        <AxlyMascot variant="celebrate" size={84} className="anim-float" />
      </div>
      <div className="grid gap-4 md:grid-cols-3 md:items-end">
        {second && <PodiumSlot item={second} onOpen={onOpen} />}
        {first && <PodiumSlot item={first} onOpen={onOpen} featured />}
        {third && <PodiumSlot item={third} onOpen={onOpen} />}
        {top.length === 1 && <div className="hidden md:block" />}
        {top.length <= 2 && <div className="hidden md:block" />}
      </div>
    </div>
  );
}

function PodiumSlot({
  item,
  onOpen,
  featured,
}: {
  item: { rank: number; prompt: Prompt };
  onOpen: (id: string) => void;
  featured?: boolean;
}) {
  const { prompt } = item;
  const { t } = useI18n();
  const M = item.rank === 1 ? Crown : item.rank === 2 ? Medal : Award;
  const accent =
    item.rank === 1 ? "#F4C430" : item.rank === 2 ? "#C7D2DE" : "#CD8A54";
  return (
    <Card
      className={cn(
        "relative flex cursor-pointer flex-col gap-3 p-4 transition-all duration-200 hover:-translate-y-1 hover:shadow-glow",
        featured
          ? "border-[#F4C430]/40 shadow-glow md:order-2 md:p-5"
          : "hover:border-brand/40",
      )}
      onClick={() => onOpen(prompt.id)}
    >
      {/* rank badge */}
      <div className="flex items-center justify-between">
        <span
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-bold"
          style={{ background: `${accent}22`, color: accent }}
        >
          <M size={14} /> #{item.rank}
        </span>
        {featured && (
          <span className="rounded-full bg-brand/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-brand">
            {t("Sommet du hub", "Top of the hub")}
          </span>
        )}
      </div>

      <div>
        <h3
          className={cn(
            "font-display font-semibold leading-snug text-ink",
            featured ? "text-lg" : "text-[15px]",
          )}
        >
          {prompt.title}
        </h3>
        <p className="mt-1 line-clamp-2 text-[13px] text-subtle">{prompt.description}</p>
      </div>

      <div className="flex items-center gap-2 text-xs text-subtle">
        <Avatar name={prompt.authorName} size={22} />
        <span className="truncate">{prompt.authorName}</span>
        <span className="text-subtle/60">·</span>
        <span className="truncate">{prompt.categoryName}</span>
      </div>

      <div className="flex items-center justify-between border-t border-line pt-3 text-xs">
        <StarRating value={prompt.avgRating} count={prompt.reviewCount} />
        <span className="inline-flex items-center gap-1 text-subtle tabular-nums">
          <CopyIcon size={12} /> {prompt.copyCount}
        </span>
      </div>

      {prompt.score !== null && (
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-subtle">
            {t("score pondéré", "weighted score")}{" "}
            <span className="font-semibold text-ink tabular-nums">{prompt.score.toFixed(2)}</span>
          </span>
          <Button
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              onOpen(prompt.id);
            }}
          >
            <Eye size={14} /> {t("Voir le prompt", "View Prompt")}
          </Button>
        </div>
      )}
    </Card>
  );
}
