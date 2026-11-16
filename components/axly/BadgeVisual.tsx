"use client";

import {
  Award, Trophy, Rocket, Flame, Heart, Brain, Star, Sparkles, Zap, Crown, Medal, Target, Lightbulb,
  MessageSquare, Copy, Users, BookOpen, Wand2, Gem, ThumbsUp, Coffee, Compass, Feather, Flag, Gift,
  Globe, Leaf, Megaphone, Mountain, PenTool, Puzzle, Shield, Sun, Moon, Bookmark, CalendarCheck, Clock,
  TrendingUp, Code2, Palette, Bot, Cpu, Infinity as InfinityIcon, Swords, HandHeart, Handshake, GraduationCap,
  Smile, Lock,
} from "lucide-react";
import { AxlyMascot } from "@/components/axly/AxlyMascot";
import { RARITY_META, type BadgeDesign, type Rarity } from "@/lib/badge-rules";
import { cn } from "@/lib/utils";

/** Icon library offered in the Badge Studio. */
export const ICON_LIBRARY: Record<string, React.ElementType> = {
  Award, Trophy, Rocket, Flame, Heart, Brain, Star, Sparkles, Zap, Crown, Medal, Target, Lightbulb,
  MessageSquare, Copy, Users, BookOpen, Wand2, Gem, ThumbsUp, Coffee, Compass, Feather, Flag, Gift,
  Globe, Leaf, Megaphone, Mountain, PenTool, Puzzle, Shield, Sun, Moon, Bookmark, CalendarCheck, Clock,
  TrendingUp, Code2, Palette, Bot, Cpu, Infinity: InfinityIcon, Swords, HandHeart, Handshake, GraduationCap, Smile,
};

const SHAPE_PATHS: Record<BadgeDesign["shape"], string> = {
  circle: "M50 8 A42 42 0 1 1 49.99 8 Z",
  hexagon: "M50 6 L88 28 L88 72 L50 94 L12 72 L12 28 Z",
  shield: "M50 6 L86 18 L86 46 C86 70 70 86 50 95 C30 86 14 70 14 46 L14 18 Z",
  medal: "M50 26 A34 34 0 1 1 49.99 26 Z",
};

export function BadgeVisual({
  design,
  rarity = "common",
  size = 64,
  locked = false,
  className,
  title,
}: {
  design: BadgeDesign;
  rarity?: Rarity;
  size?: number;
  locked?: boolean;
  className?: string;
  title?: string;
}) {
  const ring = RARITY_META[rarity]?.color ?? RARITY_META.common.color;
  const path = SHAPE_PATHS[design.shape] ?? SHAPE_PATHS.circle;
  const fill =
    design.style === "solid" ? design.primaryColor : design.style === "soft" ? design.secondaryColor : "#FFFFFF";
  const fg = design.style === "solid" ? design.secondaryColor : design.primaryColor;
  const iconSize = Math.round(size * (design.shape === "medal" ? 0.32 : 0.4));
  const Icon = ICON_LIBRARY[design.iconValue] ?? Award;
  const isMedal = design.shape === "medal";

  return (
    <span
      className={cn("relative inline-flex shrink-0 select-none", className)}
      style={{ width: size, height: size }}
      title={title}
      role={title ? "img" : undefined}
      aria-label={title}
    >
      <span
        className="absolute inset-0 overflow-hidden"
        style={locked ? { filter: "grayscale(1)", opacity: 0.45 } : undefined}
      >
        <svg viewBox="0 0 100 100" width={size} height={size} className="absolute inset-0" aria-hidden>
          {isMedal && (
            <g>
              <path d="M30 4 L46 4 L56 34 L40 34 Z" fill={design.secondaryColor} stroke={ring} strokeWidth="2" />
              <path d="M70 4 L54 4 L44 34 L60 34 Z" fill={design.primaryColor} stroke={ring} strokeWidth="2" />
            </g>
          )}
          <path d={path} fill={fill} stroke={ring} strokeWidth={rarity === "common" ? 4 : 6} strokeLinejoin="round" />
          <path
            d={path}
            fill="none"
            stroke={design.style === "outline" ? design.primaryColor : "#FFFFFF"}
            strokeOpacity={design.style === "outline" ? 1 : 0.35}
            strokeWidth="2"
            transform="translate(50 50) scale(0.84) translate(-50 -50)"
            strokeLinejoin="round"
          />
        </svg>

        {/* icon / emoji / image */}
        <span
          className="absolute inset-x-0 flex items-center justify-center"
          style={{ top: isMedal ? "26%" : 0, bottom: 0, color: fg }}
        >
          {design.iconType === "image" && design.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={design.imageUrl}
              alt=""
              className="object-contain"
              style={{ width: iconSize * 1.25, height: iconSize * 1.25 }}
              draggable={false}
            />
          ) : design.iconType === "emoji" ? (
            <span style={{ fontSize: iconSize * 0.95, lineHeight: 1 }}>{design.iconValue || "🏅"}</span>
          ) : (
            <Icon size={iconSize} strokeWidth={2.2} />
          )}
        </span>

        {rarity === "legendary" && !locked && (
          <span className="pointer-events-none absolute inset-0 overflow-hidden" style={{ clipPath: "circle(48% at 50% 50%)" }}>
            <span
              className="anim-shine absolute inset-y-0 -left-1/2 w-1/3"
              style={{ background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.55), transparent)", transform: "translateX(-120%) skewX(-18deg)" }}
            />
          </span>
        )}
      </span>

      {design.showMascot && !locked && (
        <span className="absolute -bottom-1 -right-1" style={{ width: size * 0.42, height: size * 0.42 }}>
          <AxlyMascot variant="proud" size={Math.round(size * 0.42)} />
        </span>
      )}
      {locked && (
        <span
          className="absolute -bottom-0.5 -right-0.5 flex items-center justify-center rounded-full border-2 border-panel bg-[#5C7080] text-white"
          style={{ width: Math.max(16, size * 0.3), height: Math.max(16, size * 0.3) }}
        >
          <Lock size={Math.max(9, Math.round(size * 0.15))} />
        </span>
      )}
    </span>
  );
}

export function RarityPill({ rarity, lang, className }: { rarity: Rarity; lang: "fr" | "en"; className?: string }) {
  const meta = RARITY_META[rarity] ?? RARITY_META.common;
  return (
    <span
      className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide", className)}
      style={{ color: meta.color, background: `${meta.color}1F` }}
    >
      {lang === "fr" ? meta.fr : meta.en}
    </span>
  );
}
