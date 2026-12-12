"use client";
import { useI18n } from "@/lib/i18n";

import { translate } from "@/lib/translations";
import { cn } from "@/lib/utils";

/**
 * Axly — the axolotl mascot of The Prompt Playground.
 * Minimal vector design: rounded head silhouette, three external gill
 * filaments each side, kind intelligent eyes, small smile.
 *
 * Expressions available:
 *   wave / happy / curious / surprised / focused / proud / celebrate /
 *   star / empty / trophy / spark / sleep
 */

export type MascotVariant =
  | "wave" | "happy" | "curious" | "surprised" | "focused"
  | "proud" | "celebrate" | "star" | "empty" | "trophy" | "spark" | "sleep";

interface MascotProps {
  variant?: MascotVariant;
  size?: number;
  className?: string;
}

const SKIN = "#FED7AA";
const SKIN_SHADE = "#F5C08A";
const GILL = "#EB6739";
const GILL_TIP = "#D4552E";
const EYE = "#012D48";
const BLUSH = "#F9A877";

/** variants sharing the default round-eyes look */
const ROUND_EYES: MascotVariant[] = ["wave", "empty", "spark"];

export function AxlyMascot({ variant = "wave", size = 96, className }: MascotProps) {
  const { lang } = useI18n();

  return (
    <svg
      viewBox="0 0 120 120"
      width={size}
      height={size}
      role="img"
      aria-label={translate(lang, "components.axly.AxlyMascot.axly.the.axolotl.mascot")}
      className={cn("select-none", className)}
    >
      {/* props behind the head */}
      {variant === "star" && <StarProp />}
      {variant === "trophy" && <TrophyProp />}
      {variant === "spark" && <SparkProp />}
      {variant === "curious" && <QuestionProp />}
      {variant === "surprised" && <ExclaimProp />}
      {variant === "proud" && <StarProp />}

      {/* gills — behind head, left then right */}
      <GillSide side="left" />
      <GillSide side="right" />

      {/* head */}
      <ellipse cx="60" cy="66" rx="34" ry="30" fill={SKIN} />
      {/* subtle top shading */}
      <ellipse cx="60" cy="76" rx="30" ry="20" fill={SKIN_SHADE} opacity="0.35" />

      {/* belly face hints */}
      <ellipse cx="60" cy="82" rx="22" ry="14" fill={SKIN} />

      {/* eyes */}
      {variant === "sleep" ? (
        <>
          <path d="M42 62 q5 5 10 0" stroke={EYE} strokeWidth="3" fill="none" strokeLinecap="round" />
          <path d="M68 62 q5 5 10 0" stroke={EYE} strokeWidth="3" fill="none" strokeLinecap="round" />
        </>
      ) : variant === "happy" || variant === "proud" ? (
        /* closed joyful arcs ^ ^ */
        <>
          <path d="M40 63 q7 -10 14 0" stroke={EYE} strokeWidth="3" fill="none" strokeLinecap="round" />
          <path d="M66 63 q7 -10 14 0" stroke={EYE} strokeWidth="3" fill="none" strokeLinecap="round" />
        </>
      ) : variant === "curious" ? (
        /* wide eyes looking up, one raised brow */
        <>
          <circle cx="46" cy="58" r="6" fill={EYE} />
          <circle cx="74" cy="58" r="6" fill={EYE} />
          <circle cx="47.8" cy="56" r="1.9" fill="#FFFFFF" />
          <circle cx="75.8" cy="56" r="1.9" fill="#FFFFFF" />
          <path d="M38 48 q6 -4 12 -2" stroke={EYE} strokeWidth="2.4" fill="none" strokeLinecap="round" />
        </>
      ) : variant === "surprised" ? (
        /* big round eyes */
        <>
          <circle cx="46" cy="61" r="7" fill={EYE} />
          <circle cx="74" cy="61" r="7" fill={EYE} />
          <circle cx="48" cy="58.6" r="2.3" fill="#FFFFFF" />
          <circle cx="76" cy="58.6" r="2.3" fill="#FFFFFF" />
        </>
      ) : variant === "focused" ? (
        /* half-lidded determined eyes */
        <>
          <path d="M38 58 h16" stroke={EYE} strokeWidth="3" fill="none" strokeLinecap="round" />
          <path d="M66 58 h16" stroke={EYE} strokeWidth="3" fill="none" strokeLinecap="round" />
          <circle cx="46" cy="60" r="3.4" fill={EYE} />
          <circle cx="74" cy="60" r="3.4" fill={EYE} />
        </>
      ) : variant === "celebrate" || variant === "star" || variant === "trophy" ? (
        /* sparkly round eyes */
        <>
          <circle cx="47" cy="62" r="5.5" fill={EYE} />
          <circle cx="73" cy="62" r="5.5" fill={EYE} />
          <circle cx="48.8" cy="60.4" r="1.8" fill="#FFFFFF" />
          <circle cx="74.8" cy="60.4" r="1.8" fill="#FFFFFF" />
          <path d="M42 52 q5 -5 10 -2" stroke={EYE} strokeWidth="2.2" fill="none" strokeLinecap="round" />
          <path d="M68 50 q5 -3 10 2" stroke={EYE} strokeWidth="2.2" fill="none" strokeLinecap="round" />
        </>
      ) : ROUND_EYES.includes(variant) ? (
        /* default kind round eyes */
        <>
          <circle cx="47" cy="62" r="5.5" fill={EYE} />
          <circle cx="73" cy="62" r="5.5" fill={EYE} />
          <circle cx="48.8" cy="60.4" r="1.8" fill="#FFFFFF" />
          <circle cx="74.8" cy="60.4" r="1.8" fill="#FFFFFF" />
        </>
      ) : null}

      {/* blush */}
      <ellipse cx="40" cy="72" rx="4.5" ry="2.8" fill={BLUSH} opacity="0.7" />
      <ellipse cx="80" cy="72" rx="4.5" ry="2.8" fill={BLUSH} opacity="0.7" />

      {/* mouth */}
      {variant === "surprised" ? (
        <ellipse cx="60" cy="78" rx="5.5" ry="7" fill={EYE} />
      ) : variant === "focused" ? (
        <path d="M52 74 h16" stroke={EYE} strokeWidth="3" fill="none" strokeLinecap="round" />
      ) : variant === "happy" || variant === "proud" || variant === "celebrate" || variant === "star" || variant === "trophy" ? (
        /* big open smile */
        <>
          <path d="M49 71 q11 14 22 0" stroke={EYE} strokeWidth="3" fill="none" strokeLinecap="round" />
          <path d="M49 71 q11 14 22 0 q-11 5 -22 0" fill={EYE} opacity="0.18" />
          {variant === "proud" && (
            <path d="M54 77 q6 4 12 0" fill="#F9A877" opacity="0.9" />
          )}
        </>
      ) : variant === "curious" ? (
        <path d="M55 75 q5 4 10 0" stroke={EYE} strokeWidth="3" fill="none" strokeLinecap="round" />
      ) : (
        <path d="M52 73 q8 7 16 0" stroke={EYE} strokeWidth="3" fill="none" strokeLinecap="round" />
      )}

      {/* crest fin on top */}
      <path d="M52 38 q8 -8 16 0" stroke={SKIN_SHADE} strokeWidth="4" fill="none" strokeLinecap="round" />

      {/* waving arm */}
      {(variant === "wave" || variant === "celebrate" || variant === "happy" || variant === "proud") && (
        <path
          d={variant === "proud" ? "M92 52 q12 -10 10 -22" : "M92 50 q10 -8 8 -18"}
          stroke={SKIN}
          strokeWidth="7"
          fill="none"
          strokeLinecap="round"
        />
      )}

      {/* confetti for celebrate */}
      {variant === "celebrate" && (
        <g>
          <rect x="16" y="24" width="6" height="6" rx="1" fill={GILL} transform="rotate(20 19 27)" />
          <rect x="98" y="16" width="5" height="5" rx="1" fill="#38BDF8" transform="rotate(30 100 18)" />
          <circle cx="30" cy="12" r="3" fill="#F4C430" />
          <circle cx="88" cy="8" r="2.5" fill={GILL_TIP} />
          <rect x="50" y="6" width="5" height="5" rx="1" fill="#A78BFA" transform="rotate(-15 52 8)" />
        </g>
      )}

      {/* sparkle for focused — little concentration sparks */}
      {variant === "focused" && (
        <g>
          <path d="M22 30 q1.5 -6 0 -10 q-1.5 4 -3 10 z" fill="#38BDF8" />
          <path d="M98 28 q1.5 -6 0 -10 q-1.5 4 -3 10 z" fill="#38BDF8" />
        </g>
      )}
    </svg>
  );
}

function GillSide({ side }: { side: "left" | "right" }) {
  const flip = side === "right";
  const g = (
    <g>
      {/* three gill filaments */}
      <path d="M14 52 Q2 46 4 34" stroke={GILL} strokeWidth="5" fill="none" strokeLinecap="round" />
      <path d="M11 62 Q-3 62 3 52" stroke={GILL} strokeWidth="5" fill="none" strokeLinecap="round" />
      <path d="M13 72 Q0 78 6 88" stroke={GILL} strokeWidth="5" fill="none" strokeLinecap="round" />
      <circle cx="4" cy="34" r="3.4" fill={GILL_TIP} />
      <circle cx="3" cy="52" r="3.4" fill={GILL_TIP} />
      <circle cx="6" cy="88" r="3.4" fill={GILL_TIP} />
    </g>
  );
  return flip ? <g transform="translate(120 0) scale(-1 1)">{g}</g> : g;
}

function StarProp() {
  return (
    <g>
      <path
        d="M60 2 l4.2 9.6 10.5 1.5 -7.6 7.4 1.8 10.4 -9 -4.7 -9 4.7 1.8 -10.4 -7.6 -7.4 10.5 -1.5 z"
        fill="#F4C430"
        stroke="#D9A82E"
        strokeWidth="1.5"
      />
    </g>
  );
}

function TrophyProp() {
  return (
    <g>
      <path d="M50 8 h20 v10 h-20 z" fill="#F4C430" />
      <path d="M46 10 h-6 q-1 10 8 11" stroke="#F4C430" strokeWidth="3" fill="none" />
      <path d="M74 10 h6 q1 10 -8 11" stroke="#F4C430" strokeWidth="3" fill="none" />
      <rect x="56" y="18" width="8" height="6" fill="#D9A82E" />
      <rect x="48" y="24" width="24" height="5" rx="2" fill="#D9A82E" />
    </g>
  );
}

function SparkProp() {
  return (
    <g>
      <path
        d="M22 18 q2 -8 0 -14 q-2 6 -4 14 z"
        fill="#38BDF8"
      />
      <path d="M14 18 q-8 2 -14 0 q6 -2 14 -4 z" fill="#38BDF8" />
      <circle cx="22" cy="4" r="2" fill="#FFFFFF" />
    </g>
  );
}

function QuestionProp() {
  return (
    <g>
      <text
        x="98"
        y="22"
        fontSize="26"
        fontWeight="700"
        fill="#38BDF8"
        fontFamily="Space Grotesk, system-ui, sans-serif"
      >
        ?
      </text>
    </g>
  );
}

function ExclaimProp() {
  return (
    <g>
      <text
        x="94"
        y="24"
        fontSize="26"
        fontWeight="700"
        fill="#F4C430"
        fontFamily="Space Grotesk, system-ui, sans-serif"
      >
        !
      </text>
    </g>
  );
}

/** Compact brand logo — axolotl head mark + wordmark */
export function AxlyLogo({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <svg viewBox="0 0 64 64" width={compact ? 30 : 34} height={compact ? 30 : 34} aria-hidden="true">
        <rect width="64" height="64" rx="20" fill="#EB6739" />
        <g>
          {/* mini gills */}
          <path d="M13 22 Q3 16 5 6" stroke="#FED7AA" strokeWidth="4.5" fill="none" strokeLinecap="round" />
          <path d="M51 22 Q61 16 59 6" stroke="#FED7AA" strokeWidth="4.5" fill="none" strokeLinecap="round" />
          <circle cx="5" cy="6" r="3" fill="#FED7AA" />
          <circle cx="59" cy="6" r="3" fill="#FED7AA" />
          {/* head */}
          <ellipse cx="32" cy="34" rx="20" ry="18" fill="#FED7AA" />
          <circle cx="24" cy="31" r="3.4" fill="#012D48" />
          <circle cx="40" cy="31" r="3.4" fill="#012D48" />
          <circle cx="25" cy="30" r="1.1" fill="#FFFFFF" />
          <circle cx="41" cy="30" r="1.1" fill="#FFFFFF" />
          <path d="M26 41 q6 5 12 0" stroke="#012D48" strokeWidth="2.6" fill="none" strokeLinecap="round" />
        </g>
      </svg>
      {!compact && (
        <span className="font-display text-[22px] font-bold tracking-tight text-ink">
          Axly
        </span>
      )}
    </span>
  );
}
