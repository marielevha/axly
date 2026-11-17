"use client";
import { scopedFetch } from '@/lib/workspace-client';


import { useRef, useState } from "react";
import { Dices, Sparkles, ArrowRight, RefreshCw } from "lucide-react";
import type { Prompt } from "@/lib/types";
import { useI18n } from "@/lib/i18n";
import { AxlyMascot } from "@/components/axly/AxlyMascot";
import { Button, Tag } from "@/components/axly/ui";
import { cn } from "@/lib/utils";

/**
 * Prompt Roulette — Axly digs into the playground and comes back with a
 * random gem. One spin, one surprise, no manipulation: the pick is
 * `ORDER BY random()` on the prompts you can genuinely see.
 */
export function PromptRoulette({ onOpenPrompt }: { onOpenPrompt: (id: string) => void }) {
  const { t } = useI18n();
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<Prompt | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [spins, setSpins] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function spin() {
    if (spinning) return;
    setSpinning(true);
    setError(null);
    // let the mascot "dig" for at least 900ms for the effect
    const started = Date.now();
    try {
      const res = await scopedFetch("/api/prompts/random", { cache: "no-store" });
      const data = (await res.json()) as { prompt?: Prompt; error?: string };
      const wait = Math.max(0, 900 - (Date.now() - started));
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        if (res.ok && data.prompt) {
          setResult(data.prompt);
          setSpins((s) => s + 1);
        } else {
          setError(data.error ?? t("Oups, la roue est vide…", "Oops, the wheel is empty…"));
        }
        setSpinning(false);
      }, wait);
    } catch {
      setSpinning(false);
      setError(t("La roue s'est coincée. Réessayez !", "The wheel got stuck. Try again!"));
    }
  }

  return (
    <div className="relative flex h-full flex-col gap-4 overflow-hidden rounded-2xl border border-brand/25 bg-brand/[0.07] p-5">
      {/* decorative blobs */}
      <div className="axly-blob pointer-events-none absolute -right-8 -top-10 h-28 w-28 bg-peach/50" aria-hidden="true" />
      <div className="axly-blob pointer-events-none absolute -bottom-10 -left-6 h-24 w-24 bg-[#F4C430]/20" aria-hidden="true" />

      <div className="relative flex items-center gap-2">
        <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-brand text-white shadow-chunky-sm">
          <Dices size={17} />
        </span>
        <div>
          <h2 className="font-display text-base font-bold text-ink">{t("Prompt Roulette", "Prompt Roulette")}</h2>
          <p className="text-[12px] text-subtle">
            {t("Laissez le hasard dénicher une pépite pour vous.", "Let chance dig up a gem for you.")}
          </p>
        </div>
      </div>

      <div className="relative flex min-h-[150px] flex-1 items-center justify-center">
        {spinning ? (
          <div className="flex flex-col items-center gap-2">
            <AxlyMascot
              variant={spins % 2 === 0 ? "focused" : "curious"}
              size={92}
              className="anim-spin-slow motion-reduce:animate-none"
            />
            <p className="text-[12px] font-medium text-subtle">{t("Axly creuse le playground…", "Axly is digging through the playground…")}</p>
          </div>
        ) : result ? (
          <div key={result.id + spins} className="anim-pop w-full rounded-xl border border-brand/25 bg-panel p-4 text-left">
            <p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-brand">
              <Sparkles size={12} />
              {t("Encore une pépite dénichée", "Another gem unearthed")}
              {spins > 1 ? " ✨" : ""}
            </p>
            <button
              onClick={() => onOpenPrompt(result.id)}
              className="block w-full cursor-pointer text-left"
            >
              <h3 className="font-display text-[15px] font-semibold leading-snug text-ink hover:text-brand">
                {result.title}
              </h3>
              <p className="mt-1 line-clamp-2 text-[12.5px] text-subtle">{result.description}</p>
            </button>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <Tag>{result.categoryName}</Tag>
              {result.tags.slice(0, 1).map((tg) => (
                <Tag key={tg}>#{tg}</Tag>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <Button size="sm" className="flex-1" onClick={() => onOpenPrompt(result.id)}>
                <ArrowRight size={13} /> {t("Ouvrir", "Open")}
              </Button>
              <Button size="sm" variant="outline" onClick={spin}>
                <RefreshCw size={13} /> {t("Encore !", "Again!")}
              </Button>
            </div>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center gap-2 text-center">
            <AxlyMascot variant="surprised" size={84} />
            <p className="text-[12.5px] text-subtle">{error}</p>
            <Button size="sm" variant="outline" onClick={spin}>
              <RefreshCw size={13} /> {t("Relancer", "Retry")}
            </Button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-1.5 text-center">
            <AxlyMascot variant="curious" size={92} className="anim-float" />
            <p className="text-[12.5px] text-subtle">
              {t("Axly a plein de surprises en réserve…", "Axly has plenty of surprises in store…")}
            </p>
          </div>
        )}
      </div>

      {!spinning && !result && !error && (
        <Button className="relative w-full" onClick={spin}>
          <Dices size={15} /> {t("Lancer la roulette", "Spin the wheel")}
        </Button>
      )}
    </div>
  );
}
