/**
 * Transactional email — Axly Mail.
 *
 * Configure AXLY_MAIL_URL and AXLY_MAIL_TOKEN to enable email delivery. sendMail NEVER throws: email is a
 * side-channel, a failure must never break the action that triggered it.
 */

interface SendMailOptions {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}

export async function sendMail({ to, subject, html, text, replyTo }: SendMailOptions): Promise<boolean> {
  const { activeWorkspace } = await import('@/lib/workspace-context');
  const workspace = activeWorkspace();
  if (workspace) {
    const { getIdentityPool } = await import('@/lib/db');
    const recipient = await getIdentityPool().query("SELECT u.id FROM organization_memberships m JOIN internal_users u ON u.id=m.user_id WHERE m.organization_id=$1 AND u.email=$2 AND m.status='active'", [workspace.id, to]);
    if (!recipient.rows.length) return false;
  }
  const url = process.env.AXLY_MAIL_URL;
  const token = process.env.AXLY_MAIL_TOKEN;
  if (!url || !token || !to) return false;
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(10000),
      redirect: 'error',
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ to, subject, html, text, replyTo }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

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
  const badgeLabel = lang === "fr" ? "Vainqueur du Top 3" : "Top 3 Winner";
  const badgeDesc =
    lang === "fr"
      ? "Un de vos prompts a atteint le podium du playground."
      : "One of your prompts reached the playground podium.";

  const subject =
    lang === "fr"
      ? `🏆 ${firstName}, votre prompt vient de monter sur le podium !`
      : `🏆 ${firstName}, your prompt just climbed onto the podium!`;

  const heading = lang === "fr" ? "Ce prompt mérite son trophée !" : "This prompt earned its trophy!";
  const intro =
    lang === "fr"
      ? `Bravo ${firstName}, votre prompt entre au Hall of Fame du Prompt Playground :`
      : `Congrats ${firstName}, your prompt just entered the Prompt Playground Hall of Fame:`;
  const badgeTitle = isNewBadge
    ? lang === "fr"
      ? "Nouveau badge débloqué"
      : "New badge unlocked"
    : lang === "fr"
      ? "Votre badge"
      : "Your badge";
  const cta = lang === "fr" ? "Voir mon prompt sur le podium" : "See my prompt on the podium";
  const footer = lang === "fr"
    ? "Axly — The Prompt Playground · Axly"
    : "Axly — The Prompt Playground · Axly";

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
              ${intro}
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
    lang === "fr"
      ? `${heading}\n\n${intro}\n\n- ${promptTitle} (${rankLabel})\n\n${badgeTitle} : ${badgeLabel} — ${badgeDesc}\n\n${cta} : ${appUrl}\n\n${footer}`
      : `${heading}\n\n${intro}\n\n- ${promptTitle} (${rankLabel})\n\n${badgeTitle}: ${badgeLabel} — ${badgeDesc}\n\n${cta}: ${appUrl}\n\n${footer}`;

  return sendMail({ to, subject, html, text });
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
      label: "Premier Prompt",
      description: "A publié un premier prompt dans le hub.",
      message: "Votre tout premier prompt est en ligne : toute l'équipe peut maintenant le copier, le noter et le commenter. Bienvenue parmi les contributeurs !",
      next: "Prochain objectif : 5 prompts publiés pour décrocher « Contributeur d'élite ».",
      cta: "Voir mes prompts",
    },
    en: {
      emoji: "🚀",
      label: "First Prompt",
      description: "Published a first prompt to the hub.",
      message: "Your very first prompt is live: the whole team can now copy, rate and comment on it. Welcome to the contributors!",
      next: "Next goal: 5 published prompts to unlock \"Top Contributor\".",
      cta: "See my prompts",
    },
  },
  top_contributor: {
    fr: {
      emoji: "🔥",
      label: "Contributeur d'élite",
      description: "A publié 5 prompts ou plus.",
      message: "Cinq prompts publiés : vous faites partie des piliers du playground. Merci de partager autant avec l'équipe !",
      next: "Visez le podium : un prompt dans le Top 3 débloque « Vainqueur du Top 3 ».",
      cta: "Voir mes prompts",
    },
    en: {
      emoji: "🔥",
      label: "Top Contributor",
      description: "Published 5 or more prompts.",
      message: "Five prompts published: you are one of the pillars of the playground. Thanks for sharing so much with the team!",
      next: "Aim for the podium: a prompt in the Top 3 unlocks \"Top 3 Winner\".",
      cta: "See my prompts",
    },
  },
  community_favorite: {
    fr: {
      emoji: "💛",
      label: "Favori de la communauté",
      description: "A reçu 10 avis ou plus.",
      message: "Vos prompts ont reçu au moins 10 avis : la communauté les utilise et prend le temps de vous le dire.",
      next: "Continuez : chaque nouvel avis vous rapproche du podium.",
      cta: "Voir mes prompts",
    },
    en: {
      emoji: "💛",
      label: "Community Favorite",
      description: "Received 10 or more reviews.",
      message: "Your prompts have received at least 10 reviews: the community uses them and takes the time to tell you.",
      next: "Keep going: every new review brings you closer to the podium.",
      cta: "See my prompts",
    },
  },
  knowledge_builder: {
    fr: {
      emoji: "🧠",
      label: "Bâtisseur de savoir",
      description: "A écrit 5 commentaires et avis ou plus.",
      message: "Vos avis et commentaires aident toute l'équipe à trouver les meilleurs prompts. Merci pour ces retours !",
      next: "Et si vous partagiez aussi vos propres prompts ?",
      cta: "Explorer le playground",
    },
    en: {
      emoji: "🧠",
      label: "Knowledge Builder",
      description: "Wrote 5 or more comments and reviews.",
      message: "Your reviews and comments help the whole team find the best prompts. Thanks for the feedback!",
      next: "Why not share your own prompts too?",
      cta: "Explore the playground",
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
    title: lang === "fr" ? `${copy.emoji} Nouveau badge : ${copy.label}` : `${copy.emoji} New badge: ${copy.label}`,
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
    lang === "fr"
      ? `${copy.emoji} ${firstName}, vous débloquez le badge « ${copy.label} » !`
      : `${copy.emoji} ${firstName}, you unlocked the "${copy.label}" badge!`;
  const greeting = lang === "fr" ? `Bravo ${firstName} !` : `Well done ${firstName}!`;
  const badgeTitle = lang === "fr" ? "Nouveau badge débloqué" : "New badge unlocked";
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
                    ${copy.emoji} ${escapeHtml(copy.label)}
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

  const sep = lang === "fr" ? " : " : ": ";
  const text = `${greeting}\n\n${copy.message}\n\n${badgeTitle}${sep}${copy.emoji} ${copy.label} — ${copy.description}\n\n${copy.next}\n\n${copy.cta}${sep}${appUrl}\n\n${footer}`;

  return sendMail({ to, subject, html, text });
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
