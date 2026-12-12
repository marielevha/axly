"use client";
import { useState } from "react";
import { Moon, Sun, Loader2, BadgeCheck, Award, Building2, UserRound, Palette, LogOut } from "lucide-react";
import { apiSend } from "@/lib/client";
import { useI18n } from "@/lib/i18n";
import type { Me } from "@/lib/types";
import { Button, Card } from "@/components/axly/ui";
import { BadgeChip } from "@/components/axly/CommunityView";
import { CategoryManager } from "@/components/axly/CategoryManager";
import { ModelManager } from "@/components/axly/ModelManager";
import { AxlyMascot } from "@/components/axly/AxlyMascot";
import { cn } from "@/lib/utils";
import { AccountSecurityPanel } from '@/components/axly/AccountSecurityPanel';
import { ConnectedAssistants } from '@/components/axly/ConnectedAssistants';
import { EmailPreferences } from '@/components/axly/EmailPreferences';

export function SettingsView({
  me,
  theme,
  onToggleTheme,
  onReloadMe,
  onOpenBadges,
}: {
  me: Me | null;
  theme: "dark" | "light";
  onToggleTheme: () => void;
  onReloadMe: () => void;
  onOpenBadges?: () => void;
}) {
  const [team, setTeam] = useState(me?.profile?.team ?? "");
  const [title, setTitle] = useState(me?.profile?.title ?? "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const { t, lang, setLang } = useI18n();

  async function save() {
    setSaving(true);
    setSaved(false);
    try {
      await apiSend("/api/profile", "PATCH", { team, title });
      setSaved(true);
      onReloadMe();
      setTimeout(() => setSaved(false), 2000);
    } catch {
      // The shared action notification explains the failure; keep the current form/state.
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h1 className="font-display text-xl font-bold tracking-tight text-ink">{t("AxlyApp.settings")}</h1>
        <p className="text-sm text-subtle">{t("SettingsView.your.profile.appearance.and.hub.preferences")}</p>
      </div>

      {/* Profile */}
      {me?.authenticated && <AccountSecurityPanel />}
      {me?.authenticated && <ConnectedAssistants />}
      {me?.authenticated && <EmailPreferences />}
      {me?.role === 'Administrateur' && <Card className="p-5">
        <a href="/accounts" className="font-semibold text-brand underline focus-visible:outline">{t("SettingsView.manage.accounts.and.roles")}</a>
      </Card>}
      <Card className="p-5">
        <h2 className="mb-4 flex items-center gap-2 font-display text-base font-semibold text-ink">
          <UserRound size={16} className="text-brand" /> {t("SettingsView.profile")}
        </h2>
        {me?.authenticated ? (
          <>
            <div className="mb-4 flex items-center gap-3">
              <AxlyMascot variant="wave" size={56} />
              <div>
                <p className="flex items-center gap-2 font-medium text-ink">
                  {me.name}
                  {me.role && (
                    <span className="rounded-md bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand">{me.role}</span>
                  )}
                </p>
                <p className="text-xs text-subtle">{me.email}</p>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-[12px] font-medium uppercase tracking-wide text-subtle">{t("PromptEditor.team")}</span>
                <input value={team} onChange={(e) => setTeam(e.target.value)} className="input" placeholder={t("SettingsView.e.g.growth.engineering")} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[12px] font-medium uppercase tracking-wide text-subtle">{t("SettingsView.role.title")}</span>
                <input value={title} onChange={(e) => setTitle(e.target.value)} className="input" placeholder={t("SettingsView.e.g.product.manager")} />
              </label>
            </div>
            <div className="mt-4 flex items-center gap-3">
              <Button onClick={save} disabled={saving}>
                {saving ? <Loader2 size={14} className="animate-spin" /> : null} {t("SettingsView.save.profile")}
              </Button>
              {saved && <span className="text-[13px] text-ok">{t("SettingsView.saved")}</span>}
              <a
                href="/api/auth/logout"
                className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-3.5 text-[13px] font-semibold text-subtle transition-colors hover:border-[#EF5350] hover:text-[#EF5350] cursor-pointer"
              >
                <LogOut size={14} /> {t("AxlyApp.sign.out")}
              </a>
            </div>
          </>
        ) : (
          <p className="text-sm text-subtle">{t("SettingsView.sign.in.to.edit.your.profile")}</p>
        )}
      </Card>

      {/* Categories — modérateurs et administrateurs */}
      {me?.role === "Administrateur" || me?.role === "Modérateur" ? (
        <CategoryManager signedIn={Boolean(me?.authenticated)} canManage={me?.role === "Administrateur"} canCreate onChanged={onReloadMe} />
      ) : null}

      {/* Modèles recommandés — modérateurs et administrateurs */}
      {me?.role === "Administrateur" || me?.role === "Modérateur" ? (
        <ModelManager signedIn={Boolean(me?.authenticated)} canManage={me?.role === "Administrateur"} canCreate onChanged={onReloadMe} />
      ) : null}

      {/* Badges */}
      <Card className="p-5">
        <h2 className="mb-4 flex items-center gap-2 font-display text-base font-semibold text-ink">
          <BadgeCheck size={16} className="text-brand" /> {t("SettingsView.badges")}
        </h2>
        {me && me.badges.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {me.badges.map((b) => <BadgeChip key={b} badgeKey={b} />)}
          </div>
        ) : (
          <p className="text-sm text-subtle">
            {me?.authenticated
              ? t("SettingsView.no.badges.yet.publish.your.first.prompt.to")
              : t("SettingsView.sign.in.to.start.earning.badges")}
          </p>
        )}
        {me?.authenticated && onOpenBadges && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
            <p className="text-[12.5px] text-subtle">{t("SettingsView.the.full.collection.your.progress.and.badges.you")}</p>
            <Button size="sm" variant="outline" onClick={onOpenBadges}>
              <Award size={14} /> {t("BadgeCollection.see.my.collection")}
            </Button>
          </div>
        )}
      </Card>

      {/* Appearance */}
      <Card className="p-5">
        <h2 className="mb-4 flex items-center gap-2 font-display text-base font-semibold text-ink">
          <Palette size={16} className="text-brand" /> {t("SettingsView.appearance")}
        </h2>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[14px] text-ink">{t("SettingsView.theme")}</p>
            <p className="text-xs text-subtle">{t("SettingsView.axly.lives.in.the.night.blue.by.default")}</p>
          </div>
          <div className="flex overflow-hidden rounded-lg border border-line">
            <button
              onClick={() => theme !== "dark" && onToggleTheme()}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 px-3 text-[13px] font-medium cursor-pointer transition-colors",
                theme === "dark" ? "bg-brand text-white" : "text-subtle hover:text-ink",
              )}
            >
              <Moon size={14} /> {t("SettingsView.dark")}
            </button>
            <button
              onClick={() => theme !== "light" && onToggleTheme()}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 px-3 text-[13px] font-medium cursor-pointer transition-colors",
                theme === "light" ? "bg-brand text-white" : "text-subtle hover:text-ink",
              )}
            >
              <Sun size={14} /> {t("SettingsView.light")}
            </button>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <div>
            <p className="text-[14px] text-ink">{t("SettingsView.language")}</p>
            <p className="text-xs text-subtle">{t("SettingsView.english.is.the.default.language.french.is.also")}</p>
          </div>
          <div className="flex overflow-hidden rounded-lg border border-line">
            {(["fr", "en"] as const).map((l) => (
              <button
                key={l}
                onClick={() => setLang(l)}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 px-3 text-[13px] font-semibold uppercase cursor-pointer transition-colors",
                  lang === l ? "bg-brand text-white" : "text-subtle hover:text-ink",
                )}
              >
                {l === "fr" ? "FR" : "EN"}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {/* About */}
      <Card className="p-5">
        <h2 className="mb-3 flex items-center gap-2 font-display text-base font-semibold text-ink">
          <Building2 size={16} className="text-brand" /> {t("SettingsView.about.axly")}
        </h2>
        <div className="flex items-center gap-4">
          <AxlyMascot variant="spark" size={64} />
          <p className="text-[13px] leading-relaxed text-subtle">
            {t("SettingsView.axly.is.your.team.s.ai.prompt.hub")}
          </p>
        </div>
      </Card>
    </div>
  );
}
