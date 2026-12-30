
import { translate } from "@/lib/translations";
/**
 * Transactional email — Axly Mail.
 *
 * Resend uses a durable encrypted queue and a dedicated worker. The legacy HTTP gateway remains supported.
 * A true result means submission was accepted, not delivered. Email failures never break the originating action.
 */

import { submitMail, type SendMailOptions } from '@/lib/mail-transport';
export async function sendMail(options: SendMailOptions): Promise<boolean> { return submitMail(options); }

// ---------------------------------------------------------------------------
// Top 3 podium entry — personalized congratulation email with the badge.
// ---------------------------------------------------------------------------

const MAIL_RANK_FR = ["1ère place 🥇", "2e place 🥈", "3e place 🥉"];
const MAIL_RANK_EN = ["1st place 🥇", "2nd place 🥈", "3rd place 🥉"];

export async function sendTop3Email(params: {
  to: string;
  name: string;
  promptTitle: string;
  rank: number; // 1..3
  isNewBadge: boolean;
  lang: "fr" | "en";
  appUrl?: string;
}): Promise<boolean> {
  const { to, name, promptTitle, rank, isNewBadge, lang } = params;
  const appUrl = params.appUrl || process.env.NEXT_PUBLIC_APP_URL || "";
  const firstName = name.split(" ")[0] || name;

  const rankLabel = (lang === "fr" ? MAIL_RANK_FR : MAIL_RANK_EN)[rank - 1] ?? `#${rank}`;
  const badgeLabel = translate(lang, "mail.top.3.winner");
  const badgeDesc =
    translate(lang, "mail.one.of.your.prompts.reached.the.playground.podium");

  const subject =
    translate(lang, "mail.your.prompt.just.climbed.onto.the.podium", { firstName: firstName });

  const heading = translate(lang, "AxlyApp.this.prompt.earned.its.trophy");
  const intro =
    translate(lang, "mail.congrats.your.prompt.just.entered.the.prompt.playground", { firstName: firstName });
  const badgeTitle = isNewBadge
    ? translate(lang, "BadgeCollection.new.badge.unlocked")
    : translate(lang, "mail.your.badge");
  const cta = translate(lang, "mail.see.my.prompt.on.the.podium");
  const footer = translate(lang, "mail.axly.the.prompt.playground.axly");

  const html = `<!DOCTYPE html>
<html lang="${lang}">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width" /></head>
<body style="margin:0;padding:0;background:#FDF4E5;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FDF4E5;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border:1px solid #EDDFC5;border-radius:16px;overflow:hidden;">
        <!-- header band -->
        <tr>
          <td style="background:#EB6739;padding:20px 28px;">
            <p style="margin:0;font:bold 20px/1.2 'Space Grotesk','DM Sans',Arial,sans-serif;color:#FFFFFF;">
              Axly &nbsp;·&nbsp; The Prompt Playground
            </p>
          </td>
        </tr>
        <!-- body -->
        <tr>
          <td style="padding:28px;">
            <h1 style="margin:0 0 8px;font:bold 24px/1.2 'Space Grotesk','DM Sans',Arial,sans-serif;color:#012D48;letter-spacing:-0.02em;">
              ${heading}
            </h1>
            <p style="margin:0 0 20px;font:15px/1.6 'DM Sans',Arial,sans-serif;color:#5C7080;">
              ${escapeHtml(intro)}
            </p>
            <!-- prompt card -->
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">
              <tr>
                <td style="background:#FEF6E9;border:1px solid #F5C08A;border-radius:12px;padding:16px;">
                  <p style="margin:0 0 6px;font:bold 17px/1.3 'Space Grotesk','DM Sans',Arial,sans-serif;color:#012D48;">
                    ${escapeHtml(promptTitle)}
                  </p>
                  <p style="margin:0;font:600 13px/1.4 'DM Sans',Arial,sans-serif;color:#EB6739;">
                    ${rankLabel}
                  </p>
                </td>
              </tr>
            </table>
            <!-- badge -->
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
              <tr>
                <td style="background:#FFF8E1;border:1px dashed #F4C430;border-radius:12px;padding:14px 16px;">
                  <p style="margin:0 0 4px;font:600 11px/1 'DM Sans',Arial,sans-serif;color:#B8860B;text-transform:uppercase;letter-spacing:0.08em;">
                    ${badgeTitle}
                  </p>
                  <p style="margin:0 0 2px;font:bold 16px/1.3 'Space Grotesk','DM Sans',Arial,sans-serif;color:#012D48;">
                    🏅 ${badgeLabel}
                  </p>
                  <p style="margin:0;font:13px/1.5 'DM Sans',Arial,sans-serif;color:#5C7080;">
                    ${badgeDesc}
                  </p>
                </td>
              </tr>
            </table>
            <a href="${escapeHtml(appUrl)}" style="display:inline-block;background:#EB6739;color:#FFFFFF;font:600 15px/1 'DM Sans',Arial,sans-serif;padding:14px 24px;border-radius:999px;text-decoration:none;">
              ${cta} →
            </a>
          </td>
        </tr>
        <!-- footer -->
        <tr>
          <td style="padding:16px 28px;background:#FBF1E2;border-top:1px solid #EDDFC5;">
            <p style="margin:0;font:12px/1.5 'DM Sans',Arial,sans-serif;color:#5C7080;text-align:center;">
              ${footer}
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  const text =
    translate(lang, "mail.message", { heading: heading, intro: intro, promptTitle: promptTitle, rankLabel: rankLabel, badgeTitle: badgeTitle, badgeLabel: badgeLabel, badgeDesc: badgeDesc, cta: cta, appUrl: appUrl, footer: footer });

  return sendMail({ to, subject, html, text, lang });
}

// ---------------------------------------------------------------------------
// Badge unlocked — one personalized email per newly earned badge.
// (The Top 3 badge is covered by sendTop3Email, which already shows it.)
// ---------------------------------------------------------------------------

export type BadgeCopy = {
  emoji: string;
  label: string;
  description: string;
  message: string;
  next: string;
  cta: string;
};

const BADGE_MAIL: Record<string, { fr: BadgeCopy; en: BadgeCopy }> = {
  first_prompt: {
    fr: {
      emoji: "🚀",
      label: translate('fr', 'mail.badgeCopy.first_prompt.label'),
      description: translate('fr', 'mail.badgeCopy.first_prompt.description'),
      message: translate('fr', 'mail.badgeCopy.first_prompt.message'),
      next: translate('fr', 'mail.badgeCopy.first_prompt.next'),
      cta: translate('fr', 'mail.badgeCopy.first_prompt.cta'),
    },
    en: {
      emoji: "🚀",
      label: translate('en', 'mail.badgeCopy.first_prompt.label'),
      description: translate('en', 'mail.badgeCopy.first_prompt.description'),
      message: translate('en', 'mail.badgeCopy.first_prompt.message'),
      next: translate('en', 'mail.badgeCopy.first_prompt.next'),
      cta: translate('en', 'mail.badgeCopy.first_prompt.cta'),
    },
  },
  top_contributor: {
    fr: {
      emoji: "🔥",
      label: translate('fr', 'mail.badgeCopy.top_contributor.label'),
      description: translate('fr', 'mail.badgeCopy.top_contributor.description'),
      message: translate('fr', 'mail.badgeCopy.top_contributor.message'),
      next: translate('fr', 'mail.badgeCopy.top_contributor.next'),
      cta: translate('fr', 'mail.badgeCopy.top_contributor.cta'),
    },
    en: {
      emoji: "🔥",
      label: translate('en', 'mail.badgeCopy.top_contributor.label'),
      description: translate('en', 'mail.badgeCopy.top_contributor.description'),
      message: translate('en', 'mail.badgeCopy.top_contributor.message'),
      next: translate('en', 'mail.badgeCopy.top_contributor.next'),
      cta: translate('en', 'mail.badgeCopy.top_contributor.cta'),
    },
  },
  community_favorite: {
    fr: {
      emoji: "💛",
      label: translate('fr', 'mail.badgeCopy.community_favorite.label'),
      description: translate('fr', 'mail.badgeCopy.community_favorite.description'),
      message: translate('fr', 'mail.badgeCopy.community_favorite.message'),
      next: translate('fr', 'mail.badgeCopy.community_favorite.next'),
      cta: translate('fr', 'mail.badgeCopy.community_favorite.cta'),
    },
    en: {
      emoji: "💛",
      label: translate('en', 'mail.badgeCopy.community_favorite.label'),
      description: translate('en', 'mail.badgeCopy.community_favorite.description'),
      message: translate('en', 'mail.badgeCopy.community_favorite.message'),
      next: translate('en', 'mail.badgeCopy.community_favorite.next'),
      cta: translate('en', 'mail.badgeCopy.community_favorite.cta'),
    },
  },
  knowledge_builder: {
    fr: {
      emoji: "🧠",
      label: translate('fr', 'mail.badgeCopy.knowledge_builder.label'),
      description: translate('fr', 'mail.badgeCopy.knowledge_builder.description'),
      message: translate('fr', 'mail.badgeCopy.knowledge_builder.message'),
      next: translate('fr', 'mail.badgeCopy.knowledge_builder.next'),
      cta: translate('fr', 'mail.badgeCopy.knowledge_builder.cta'),
    },
    en: {
      emoji: "🧠",
      label: translate('en', 'mail.badgeCopy.knowledge_builder.label'),
      description: translate('en', 'mail.badgeCopy.knowledge_builder.description'),
      message: translate('en', 'mail.badgeCopy.knowledge_builder.message'),
      next: translate('en', 'mail.badgeCopy.knowledge_builder.next'),
      cta: translate('en', 'mail.badgeCopy.knowledge_builder.cta'),
    },
  },
};

/** Built-in copy for the original badges (used to seed their Badge Studio definitions). */
export function legacyBadgeCopy(badgeKey: string, lang: "fr" | "en"): BadgeCopy | null {
  return BADGE_MAIL[badgeKey]?.[lang] ?? null;
}

/** In-app notification text for a newly earned badge (same copy as the email). */
export function badgeNotificationText(badgeKey: string, lang: "fr" | "en"): { title: string; body: string } | null {
  const copy = BADGE_MAIL[badgeKey]?.[lang];
  if (!copy) return null;
  return {
    title: translate(lang, "badge.engine.new.badge", { emoji: copy.emoji, label: copy.label }),
    body: copy.message,
  };
}

export async function sendBadgeEmail(params: {
  to: string;
  name: string;
  badgeKey: string;
  lang: "fr" | "en";
  appUrl?: string;
  /** Copy coming from the Badge Studio definition (overrides the built-in copy). */
  copy?: BadgeCopy;
}): Promise<boolean> {
  const { to, name, badgeKey, lang } = params;
  const copy = params.copy ?? BADGE_MAIL[badgeKey]?.[lang];
  if (!copy) return false;
  const appUrl = params.appUrl || process.env.NEXT_PUBLIC_APP_URL || "";
  const firstName = name.split(" ")[0] || name;

  const subject =
    translate(lang, "mail.you.unlocked.the.badge", { emoji: copy.emoji, firstName: firstName, label: copy.label });
  const greeting = translate(lang, "mail.well.done", { firstName: firstName });
  const badgeTitle = translate(lang, "BadgeCollection.new.badge.unlocked");
  const footer = "Axly — The Prompt Playground · Axly";

  const html = `<!DOCTYPE html>
<html lang="${lang}">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width" /></head>
<body style="margin:0;padding:0;background:#FDF4E5;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FDF4E5;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border:1px solid #EDDFC5;border-radius:16px;overflow:hidden;">
        <tr>
          <td style="background:#EB6739;padding:20px 28px;">
            <p style="margin:0;font:bold 20px/1.2 'Space Grotesk','DM Sans',Arial,sans-serif;color:#FFFFFF;">
              Axly &nbsp;·&nbsp; The Prompt Playground
            </p>
          </td>
        </tr>
        <tr>
          <td style="padding:28px;">
            <h1 style="margin:0 0 8px;font:bold 24px/1.2 'Space Grotesk','DM Sans',Arial,sans-serif;color:#012D48;letter-spacing:-0.02em;">
              ${escapeHtml(greeting)}
            </h1>
            <p style="margin:0 0 20px;font:15px/1.6 'DM Sans',Arial,sans-serif;color:#5C7080;">
              ${escapeHtml(copy.message)}
            </p>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">
              <tr>
                <td style="background:#FFF8E1;border:1px dashed #F4C430;border-radius:12px;padding:16px;">
                  <p style="margin:0 0 6px;font:600 11px/1 'DM Sans',Arial,sans-serif;color:#B8860B;text-transform:uppercase;letter-spacing:0.08em;">
                    ${badgeTitle}
                  </p>
                  <p style="margin:0 0 4px;font:bold 18px/1.3 'Space Grotesk','DM Sans',Arial,sans-serif;color:#012D48;">
                    ${escapeHtml(copy.emoji)} ${escapeHtml(copy.label)}
                  </p>
                  <p style="margin:0;font:13px/1.5 'DM Sans',Arial,sans-serif;color:#5C7080;">
                    ${escapeHtml(copy.description)}
                  </p>
                </td>
              </tr>
            </table>
            <p style="margin:0 0 24px;font:14px/1.6 'DM Sans',Arial,sans-serif;color:#012D48;">
              ${escapeHtml(copy.next)}
            </p>
            <a href="${escapeHtml(appUrl)}" style="display:inline-block;background:#EB6739;color:#FFFFFF;font:600 15px/1 'DM Sans',Arial,sans-serif;padding:14px 24px;border-radius:999px;text-decoration:none;">
              ${escapeHtml(copy.cta)} →
            </a>
          </td>
        </tr>
        <tr>
          <td style="padding:16px 28px;background:#FBF1E2;border-top:1px solid #EDDFC5;">
            <p style="margin:0;font:12px/1.5 'DM Sans',Arial,sans-serif;color:#5C7080;text-align:center;">
              ${footer}
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  const sep = translate(lang, "mail.message.fefdb2");
  const text = `${greeting}\n\n${copy.message}\n\n${badgeTitle}${sep}${copy.emoji} ${copy.label} — ${copy.description}\n\n${copy.next}\n\n${copy.cta}${sep}${appUrl}\n\n${footer}`;

  return sendMail({ to, subject, html, text, lang });
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
