import { NextResponse } from "next/server";
import { getCurrentUser, getRole, roleAtLeast, getRequestLang, type CurrentUser } from "@/lib/server-user";
import {
  RARITIES,
  BADGE_CATEGORIES,
  SHAPES,
  BADGE_STYLES,
  parseRuleTree,
  type RuleGroup,
  type Lang,
} from "@/lib/badge-rules";

export const NO_STORE = { "cache-control": "no-store" };

/** Only Administrators may use the Badge Studio. */
export async function requireAdmin(
  req: Request,
): Promise<{ user: CurrentUser; lang: Lang } | { response: NextResponse }> {
  const lang = getRequestLang(req);
  const user = await getCurrentUser(req);
  if (!user) {
    return { response: NextResponse.json({ error: lang === "fr" ? "Connexion requise." : "Sign-in required." }, { status: 401 }) };
  }
  if (!roleAtLeast(await getRole(req), "Modérateur")) {
    return {
      response: NextResponse.json(
        { error: lang === "fr" ? "Le Badge Studio est réservé aux modérateurs et aux administrateurs." : "The Badge Studio is for moderators and administrators only." },
        { status: 403 },
      ),
    };
  }
  return { user, lang };
}

export function bad(lang: Lang, fr: string, en: string, status = 400) {
  return NextResponse.json({ error: lang === "fr" ? fr : en }, { status });
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const ICON = /^[A-Za-z0-9]{1,40}$/;
export const MAX_IMAGE_BYTES = 500 * 1024;

/** Validates an uploaded PNG/SVG data URL. SVGs with active content are refused. */
export function validateImage(dataUrl: string, lang: Lang): { ok: true } | { ok: false; error: string } {
  const t = (fr: string, en: string) => (lang === "fr" ? fr : en);
  const m = /^data:image\/(png|svg\+xml);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return { ok: false, error: t("Seuls les fichiers PNG ou SVG sont acceptés.", "Only PNG or SVG files are accepted.") };
  const buf = Buffer.from(m[2], "base64");
  if (buf.length > MAX_IMAGE_BYTES) return { ok: false, error: t("L'image dépasse 500 Ko.", "The image is larger than 500 KB.") };
  if (m[1] === "png") {
    const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    if (!sig.every((b, i) => buf[i] === b)) return { ok: false, error: t("Ce fichier n'est pas un PNG valide.", "This file is not a valid PNG.") };
    return { ok: true };
  }
  const text = buf.toString("utf8");
  if (!/<svg[\s>]/i.test(text)) return { ok: false, error: t("Ce fichier n'est pas un SVG valide.", "This file is not a valid SVG.") };
  const dangerous = [
    /<script/i,
    /\son[a-z]+\s*=/i,
    /javascript:/i,
    /<foreignObject/i,
    /<iframe/i,
    /<embed/i,
    /<object/i,
    /<!ENTITY/i,
    /(?:xlink:)?href\s*=\s*["']\s*(?!#)/i,
  ];
  if (dangerous.some((r) => r.test(text))) {
    return {
      ok: false,
      error: t(
        "Ce SVG contient du contenu actif (scripts, liens ou événements) : exportez une version simple.",
        "This SVG contains active content (scripts, links or events): export a plain version.",
      ),
    };
  }
  return { ok: true };
}

export interface BadgeInput {
  name: string;
  nameEn: string;
  description: string;
  descriptionEn: string;
  message: string;
  messageEn: string;
  rarity: string;
  category: string;
  startsAt: Date | null;
  endsAt: Date | null;
  visibleOnProfile: boolean;
  repeatable: boolean;
  repeatPeriod: string;
  temporary: boolean;
  design: {
    shape: string;
    primaryColor: string;
    secondaryColor: string;
    style: string;
    iconType: string;
    iconValue: string;
    showMascot: boolean;
  };
  /** undefined = keep the current image */
  imageData?: string | null;
  tree: RuleGroup;
}

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function date(v: unknown): Date | null | "invalid" {
  if (v === null || v === undefined || v === "") return null;
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? "invalid" : d;
}

export function parseBadgeInput(body: unknown, lang: Lang): { input: BadgeInput } | { error: string } {
  const t = (fr: string, en: string) => (lang === "fr" ? fr : en);
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const name = str(b.name, 60);
  if (name.length < 2) return { error: t("Le nom du badge doit faire au moins 2 caractères.", "The badge name must be at least 2 characters.") };
  const rarity = RARITIES.includes(b.rarity as never) ? String(b.rarity) : "common";
  const category = BADGE_CATEGORIES.includes(b.category as never) ? String(b.category) : "contribution";
  const startsAt = date(b.startsAt);
  const endsAt = date(b.endsAt);
  if (startsAt === "invalid" || endsAt === "invalid") return { error: t("Date invalide.", "Invalid date.") };
  if (startsAt && endsAt && endsAt < startsAt)
    return { error: t("La date de fin doit être après la date de début.", "The end date must be after the start date.") };

  const d = (b.design && typeof b.design === "object" ? b.design : {}) as Record<string, unknown>;
  const iconType = d.iconType === "emoji" || d.iconType === "image" ? d.iconType : "icon";
  let iconValue = str(d.iconValue, 40);
  if (iconType === "icon" && !ICON.test(iconValue)) iconValue = "Award";
  if (iconType === "emoji") iconValue = [...iconValue].slice(0, 4).join("") || "🏅";
  const design = {
    shape: SHAPES.includes(d.shape as never) ? String(d.shape) : "circle",
    primaryColor: HEX.test(String(d.primaryColor)) ? String(d.primaryColor) : "#EB6739",
    secondaryColor: HEX.test(String(d.secondaryColor)) ? String(d.secondaryColor) : "#FED7AA",
    style: BADGE_STYLES.includes(d.style as never) ? String(d.style) : "solid",
    iconType,
    iconValue,
    showMascot: d.showMascot === true,
  };

  let imageData: string | null | undefined;
  if (typeof b.imageData === "string" && b.imageData) {
    const check = validateImage(b.imageData, lang);
    if (!check.ok) return { error: check.error };
    imageData = b.imageData;
  } else if (b.imageData === null) imageData = null;

  const parsed = parseRuleTree(b.tree, lang);
  if (!parsed.tree || parsed.errors.length) return { error: parsed.errors[0] ?? t("Règle invalide.", "Invalid rule.") };

  const repeatable = b.repeatable === true;
  return {
    input: {
      name,
      nameEn: str(b.nameEn, 60),
      description: str(b.description, 240),
      descriptionEn: str(b.descriptionEn, 240),
      message: str(b.message, 500),
      messageEn: str(b.messageEn, 500),
      rarity,
      category,
      startsAt,
      endsAt,
      visibleOnProfile: b.visibleOnProfile !== false,
      repeatable,
      repeatPeriod: repeatable && (b.repeatPeriod === "weekly" || b.repeatPeriod === "monthly") ? b.repeatPeriod : repeatable ? "monthly" : "none",
      temporary: b.temporary === true,
      design,
      imageData,
      tree: parsed.tree,
    },
  };
}

export function slugify(s: string): string {
  return (
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40) || "badge"
  );
}

export function toIso(v: unknown): string | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
