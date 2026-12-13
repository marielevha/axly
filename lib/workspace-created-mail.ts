import { sendMail } from '@/lib/mail';
import { transactionalTemplate } from '@/lib/mail-templates';
import { translate } from '@/lib/translations';
import type { Lang } from '@/lib/language';
import type { WorkspaceSummary } from '@/lib/workspace-types';
import { logger } from '@/lib/logger';

export async function notifyWorkspaceCreated(user: {id: string; email: string}, workspace: WorkspaceSummary, lang: Lang): Promise<boolean> {
  try {
    const url = new URL(`/w/${workspace.slug}/billing`,process.env.NEXT_PUBLIC_APP_URL);
    if (!['http:','https:'].includes(url.protocol) || (process.env.NODE_ENV === 'production' && url.protocol !== 'https:')) throw new Error('Invalid application origin');
    const message = transactionalTemplate({lang,
      title:translate(lang,'mail.workspaceCreated.title'),
      intro:translate(lang,'mail.workspaceCreated.intro',{name:workspace.name,plan:workspace.plan_key === 'team' ? 'Team' : 'Starter'}),
      action:translate(lang,'mail.workspaceCreated.action'),url:url.toString(),
      note:translate(lang,'mail.workspaceCreated.note'),
    });
    const submitted = await sendMail({to:user.email,...message,kind:'transactional',lang,organizationId:workspace.id,actorId:user.id,dedupeKey:`workspace-created:${workspace.id}`});
    if (!submitted) logger.warn('mail.workspace_creation_not_queued',{organizationId:workspace.id});
    return submitted;
  } catch {
    logger.warn('mail.workspace_creation_not_queued',{organizationId:workspace.id});
    return false;
  }
}
