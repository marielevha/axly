"use client";

import { useState } from "react";
import { Gem, FolderOpen } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { FavoritesView } from "@/components/axly/FavoritesView";
import { CollectionsView } from "@/components/axly/CollectionsView";
import { cn } from "@/lib/utils";

/**
 * "Mes pépites" — the treasure chest: favorites and collections side by side.
 */
export function PepitesView({
  onOpenPrompt,
  signedIn,
  onSignIn,
  onExplore,
  onChanged,
}: {
  onOpenPrompt: (id: string) => void;
  signedIn: boolean;
  onSignIn: () => void;
  onExplore: () => void;
  onChanged: () => void;
}) {
  const { t } = useI18n();
  const [tab, setTab] = useState<"favorites" | "collections">("favorites");

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-xl font-bold tracking-tight text-ink">
          {t("Mes pépites", "My Gems")}
        </h1>
        <p className="text-sm text-subtle">
          {t(
            "Vos trésors : les prompts épinglés et vos kits thématiques.",
            "Your treasures: pinned prompts and your themed kits.",
          )}
        </p>
      </div>

      {/* playful tab switch */}
      <div className="inline-flex items-center gap-1 rounded-full border border-line bg-panel p-1">
        <PepitesTab
          active={tab === "favorites"}
          onClick={() => setTab("favorites")}
          icon={Gem}
          label={t("Favoris", "Favorites")}
        />
        <PepitesTab
          active={tab === "collections"}
          onClick={() => setTab("collections")}
          icon={FolderOpen}
          label={t("Collections", "Collections")}
        />
      </div>

      {tab === "favorites" ? (
        <FavoritesView
          onOpenPrompt={onOpenPrompt}
          signedIn={signedIn}
          onSignIn={onSignIn}
          onExplore={onExplore}
          embedded
        />
      ) : (
        <CollectionsView
          signedIn={signedIn}
          onSignIn={onSignIn}
          onOpenPrompt={onOpenPrompt}
          onChanged={onChanged}
          embedded
        />
      )}
    </div>
  );
}

function PepitesTab({
  active,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ElementType;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[13px] font-semibold transition-all cursor-pointer",
        active ? "bg-brand text-white shadow-chunky-sm" : "text-subtle hover:text-ink",
      )}
    >
      <Icon size={14} /> {label}
    </button>
  );
}
