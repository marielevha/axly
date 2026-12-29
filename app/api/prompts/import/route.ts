import { getSessionFromRequest } from '@/lib/auth/session';
import { promptImportEnabled } from '@/lib/prompt-import-preferences';
import { isSameOrigin } from '@/lib/request-origin';
import { readMailJson, MailRequestError } from '@/lib/mail-http';
import { getCurrentUser, getRequestLang } from '@/lib/server-user';
import { translate, type MessageKey } from '@/lib/translations';
import { parsePromptImport, PROMPT_IMPORT_BYTES } from '@/lib/prompt-import';
import { createPromptsAtomically } from '@/lib/prompt-write';
import { ensureSeeded, extractVariables } from '@/lib/seed';
import { activeWorkspace } from '@/lib/workspace-context';
export const dynamic = 'force-dynamic';
export async function POST(req: Request) {
  const headers = { 'cache-control': 'no-store' };
  const fail = (key: MessageKey, status: number) => Response.json({ error: translate(getRequestLang(req), key) }, { status, headers });
  try {
    const session = await getSessionFromRequest(req);
    if (!session) return fail('PromptImport.signin', 401);
    if (!isSameOrigin(req)) return fail('PromptImport.forbidden', 403);
    if (activeWorkspace()?.role === 'viewer') return fail('PromptImport.forbidden', 403);
    if (!await promptImportEnabled(session.sub)) return fail('PromptImport.disabled', 403);
    const input = await readMailJson(req, PROMPT_IMPORT_BYTES);
    let rows;
    try { rows = parsePromptImport(input); } catch { return fail('PromptImport.invalid', 400); }
    await ensureSeeded();
    const user = await getCurrentUser(req);
    if (!user) return fail('PromptImport.signin', 401);
    const prompts = await createPromptsAtomically(rows.map(row => ({ ...row,
      categoryId: null, challengeId: null, aiModel: 'Any model', difficulty: 'Intermediate',
      variables: extractVariables(row.body), variableTypes: {}, variableOptions: {},
      status: 'draft', visibility: 'private', authorEmail: user.email, authorName: user.name, publishedAt: null,
    })), user.email);
    return Response.json({ imported: prompts.length, ids: prompts.map(row => row.id) }, { status: 201, headers });
  } catch (error) {
    return fail(error instanceof MailRequestError ? 'PromptImport.invalid' : 'PromptImport.failed', error instanceof MailRequestError ? error.status : 503);
  }
}
