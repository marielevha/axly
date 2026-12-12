
import { translate } from "@/lib/translations";
import { AlignLeft, CalendarDays, Hash, ListChecks, Type } from "lucide-react";
import type { ElementType } from "react";
import type { VariableType } from "@/lib/types";

/** Libellé + icône de chaque type de variable, dans l'ordre d'affichage. */
export const VARIABLE_TYPE_META: { key: VariableType; fr: string; en: string; icon: ElementType }[] = [
  { key: "text", fr: translate('fr', "variableTypes.text"), en: translate('en', "variableTypes.text"), icon: Type },
  { key: "longtext", fr: translate('fr', "variableTypes.long.text"), en: translate('en', "variableTypes.long.text"), icon: AlignLeft },
  { key: "number", fr: translate('fr', "variableTypes.number"), en: translate('en', "variableTypes.number"), icon: Hash },
  { key: "date", fr: translate('fr', "MailAdminView.date"), en: translate('en', "MailAdminView.date"), icon: CalendarDays },
  { key: "choice", fr: translate('fr', "variableTypes.choice.list"), en: translate('en', "variableTypes.choice.list"), icon: ListChecks },
];

export function variableTypeMeta(type: VariableType | undefined) {
  return VARIABLE_TYPE_META.find((m) => m.key === type) ?? VARIABLE_TYPE_META[0];
}

/** "2026-11-16" → "16 novembre 2026" (FR) / "16 November 2026" (EN). Valeur inchangée si invalide. */
export function formatDateValue(value: string, lang: "fr" | "en"): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return value;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (isNaN(d.getTime())) return value;
  return d.toLocaleDateString(lang === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "long", year: "numeric" });
}
