
import { translate } from "@/lib/translations";
export type McpLanguage = 'fr' | 'en';
import { DEFAULT_LANG } from '@/lib/language';
export function mcpLanguage(req: Request): McpLanguage {
  const cookie = req.headers.get('cookie')?.match(/(?:^|;\s*)axly-lang=(fr|en)(?:;|$)/)?.[1];
  if (cookie) return cookie as McpLanguage;
  const languages = (req.headers.get('accept-language') ?? '').split(',').map((part, index) => {
    const [language, ...parameters] = part.trim().split(';');
    const weight = parameters.find(p => p.trim().startsWith('q='))?.trim().slice(2);
    return { language: language.toLowerCase().split('-')[0], weight: weight === undefined ? 1 : Number(weight), index };
  }).filter(item => ['fr','en'].includes(item.language) && item.weight > 0 && item.weight <= 1)
    .sort((a, b) => b.weight - a.weight || a.index - b.index);
  return languages[0]?.language === 'fr' ? 'fr' : DEFAULT_LANG;
}
const messages: Record<string, string> = {
  [translate('en', 'McpDrafts.saved')]: translate('fr', 'McpDrafts.saved'),
  [translate('en', 'McpDrafts.changed')]: translate('fr', 'McpDrafts.changed'),
  'Origin refused.': translate('fr', "lib.mailhttp.origin.refused"),
  'Service unavailable.': translate('fr', "lib.mcplocalization.service.unavailable"),
  'Service temporarily unavailable.': translate('fr', "lib.mcplocalization.service.temporarily.unavailable"),
  'Accept must include application/json and text/event-stream.': translate('fr', "lib.mcplocalization.accept.must.include.application.json.and.text.event"),
  'Expected application/json.': translate('fr', "lib.mcplocalization.expected.application.json"),
  'Unsupported protocol version.': translate('fr', "lib.mcplocalization.unsupported.protocol.version"),
  'Request too large.': translate('fr', "lib.mailhttp.request.too.large"),
  'Invalid JSON.': translate('fr', "lib.mcplocalization.invalid.json"),
  'Invalid request.': translate('fr', "ai.models.invalid.request"),
  'Invalid parameters.': translate('fr', "lib.mcplocalization.invalid.parameters"),
  'Invalid initialization.': translate('fr', "lib.mcplocalization.invalid.initialization"),
  'Method not found.': translate('fr', "lib.mcplocalization.method.not.found"),
  'Unknown tool.': translate('fr', "lib.mcplocalization.unknown.tool"),
  'Arguments must be an object.': translate('fr', "lib.mcplocalization.arguments.must.be.an.object"),
  'Unsupported argument.': translate('fr', "lib.mcplocalization.unsupported.argument"),
  'Invalid integer argument.': translate('fr', "lib.mcplocalization.invalid.integer.argument"),
  'Invalid argument.': translate('fr', "lib.mcplocalization.invalid.argument"),
  'Missing required argument.': translate('fr', "lib.mcplocalization.missing.required.argument"),
  'Axly is temporarily unavailable. Please retry later.': translate('fr', "lib.mcplocalization.axly.is.temporarily.unavailable.please.retry.later"),
  'Insufficient permission.': translate('fr', "lib.mcplocalization.insufficient.permission"),
  'Insufficient scope': translate('fr', "lib.mcplocalization.insufficient.scope"),
  'This write permission was not authorized.': translate('fr', "lib.mcplocalization.this.write.permission.was.not.authorized"),
  'Prompt inaccessible. Private drafts require private:read.': translate('fr', "lib.mcplocalization.prompt.inaccessible.private.drafts.require.private.read"),
  'You must belong to the selected team.': translate('fr', "lib.mcplocalization.you.must.belong.to.the.selected.team"),
  'Provide at least one content change.': translate('fr', "lib.mcplocalization.provide.at.least.one.content.change"),
  'Prompt changed. Read the current revision before preparing this action.': translate('fr', "lib.mcplocalization.prompt.changed.read.the.current.revision.before.preparing"),
  'Nothing has been changed. Ask the user to review and approve this exact action in Axly, then check get_mcp_action.': translate('fr', "lib.mcplocalization.nothing.has.been.changed.ask.the.user.to"),
  'Action inaccessible.': translate('fr', "lib.mcplocalization.action.inaccessible"),
  'Connection expired or revoked.': translate('fr', "lib.mcplocalization.connection.expired.or.revoked"),
  'Prompt changed or access revoked. Prepare a new action.': translate('fr', "lib.mcplocalization.prompt.changed.or.access.revoked.prepare.a.new"),
  'Invalid decision.': translate('fr', "lib.mcplocalization.invalid.decision"),
  'This action was already processed or expired.': translate('fr', "lib.mcplocalization.this.action.was.already.processed.or.expired"),
  'Execution result uncertain. Check the prompt in Axly; do not retry automatically.': translate('fr', "lib.mcplocalization.execution.result.uncertain.check.the.prompt.in.axly"),
  'Teams access is not authorized.': translate('fr', "lib.mcplocalization.teams.access.is.not.authorized"),
  'This workspace was not authorized for this connection.': translate('fr', "lib.mcplocalization.this.workspace.was.not.authorized.for.this.connection"),
  'Viewer access is read only.': translate('fr', "lib.mcplocalization.viewer.access.is.read.only"),
  'An active Teams subscription is required.': translate('fr', "lib.mcplocalization.an.active.teams.subscription.is.required"),
  'Invalid category.': translate('fr', "category.access.invalid.category"),
  'This category does not exist.': translate('fr', "lib.mcplocalization.this.category.does.not.exist"),
  'This category is awaiting validation.': translate('fr', "category.access.this.category.is.awaiting.validation"),
  'This model does not exist.': translate('fr', "lib.mcplocalization.this.model.does.not.exist"),
  'This model is awaiting validation.': translate('fr', "ai.models.this.model.is.awaiting.validation"),
};
export function mcpText(value: string, lang: McpLanguage): string { return lang === 'fr' ? messages[value] ?? value : value; }
export const toolDescriptionsFr: Record<string, string> = {
  search_prompts: 'Rechercher des prompts publics publiés dans Axly Community.',
  get_prompt: 'Lire un prompt public avec son auteur et sa dernière version.',
  list_categories: 'Lister les catégories publiques approuvées.',
  get_top_prompts: 'Consulter les classements Community calculés avec la notation pondérée existante.',
  get_random_prompt: 'Découvrir un prompt public au hasard.',
  list_my_prompts: 'Lire mes prompts Community. Les contenus privés et brouillons nécessitent le droit private:read.',
  get_my_prompt: 'Lire un de mes prompts Community. Les contenus privés et brouillons nécessitent le droit private:read.',
  list_my_favorites: 'Lire mes favoris en excluant les prompts inaccessibles.',
  list_my_collections: 'Lister mes collections personnelles.',
  get_my_collection: 'Lire les prompts accessibles d’une de mes collections.',
  list_workspaces: 'Lister uniquement les espaces Teams autorisés explicitement pour cette connexion.',
  list_workspace_prompts: 'Lire les prompts accessibles dans l’espace Teams sélectionné.',
  get_workspace_prompt: 'Lire un prompt Teams accessible et sa révision actuelle.',
  list_workspace_teams: 'Lister mes équipes autorisées dans cet espace de travail.',
  list_workspace_categories: 'Lister les catégories approuvées dans cet espace de travail.',
  create_prompt: translate('fr', 'McpDrafts.createDescription'),
  update_prompt: translate('fr', 'McpDrafts.updateDescription'),
  publish_prompt: 'Préparer la publication d’un de mes prompts dans l’espace et pour l’audience indiqués. Aucun transfert entre espaces. Une confirmation humaine dans Axly est nécessaire.',
  get_mcp_action: 'Consulter le résultat d’une action préparée. Ne pas relancer une action en cours d’exécution.',
};
const oauthDescriptions: Record<string, [string, string]> = {
  login_required: [translate('fr', "lib.mcplocalization.sign.in.to.your.axly.account"), translate('en', "lib.mcplocalization.sign.in.to.your.axly.account")],
  https_required: [translate('fr', "lib.mcplocalization.assistant.connections.require.https.in.production"), translate('en', "lib.mcplocalization.assistant.connections.require.https.in.production")],
  server_not_configured: [translate('fr', "lib.mcplocalization.the.public.axly.url.must.be.configured"), translate('en', "lib.mcplocalization.the.public.axly.url.must.be.configured")],
  invalid_request: [translate('fr', "lib.mcplocalization.the.request.is.invalid.or.expired.start.again"), translate('en', "lib.mcplocalization.the.request.is.invalid.or.expired.start.again")],
  invalid_scope: [translate('fr', "lib.mcplocalization.check.the.selected.permissions.and.organizations"), translate('en', "lib.mcplocalization.check.the.selected.permissions.and.organizations")],
  invalid_redirect_uri: [translate('fr', "lib.mcplocalization.the.assistant.redirect.url.is.not.authorized"), translate('en', "lib.mcplocalization.the.assistant.redirect.url.is.not.authorized")],
  invalid_client_metadata: [translate('fr', "lib.mcplocalization.the.assistant.registration.details.are.invalid"), translate('en', "lib.mcplocalization.the.assistant.registration.details.are.invalid")],
  invalid_grant: [translate('fr', "lib.mcplocalization.the.authorization.is.invalid.expired.or.already.used"), translate('en', "lib.mcplocalization.the.authorization.is.invalid.expired.or.already.used")],
  invalid_target: [translate('fr', "lib.mcplocalization.the.requested.resource.is.not.authorized"), translate('en', "lib.mcplocalization.the.requested.resource.is.not.authorized")],
  invalid_token: [translate('fr', "lib.mcplocalization.the.connection.expired.or.was.revoked.reconnect.your"), translate('en', "lib.mcplocalization.the.connection.expired.or.was.revoked.reconnect.your")],
  insufficient_scope: [translate('fr', "lib.mcplocalization.the.granted.permissions.do.not.allow.this.action"), translate('en', "lib.mcplocalization.the.granted.permissions.do.not.allow.this.action")],
  slow_down: [translate('fr', "lib.mcplocalization.too.many.requests.wait.before.trying.again"), translate('en', "lib.mcplocalization.too.many.requests.wait.before.trying.again")],
  registration_unavailable: [translate('fr', "lib.mcplocalization.assistant.registration.is.temporarily.unavailable"), translate('en', "lib.mcplocalization.assistant.registration.is.temporarily.unavailable")],
  origin_refused: [translate('fr', "lib.mailhttp.origin.refused"), translate('en', "lib.mailhttp.origin.refused")],
  unsupported_grant_type: [translate('fr', "lib.mcplocalization.this.grant.type.is.not.supported"), translate('en', "lib.mcplocalization.this.grant.type.is.not.supported")],
  temporarily_unavailable: [translate('fr', "lib.mcplocalization.the.service.is.temporarily.unavailable.please.retry.later"), translate('en', "lib.mcplocalization.the.service.is.temporarily.unavailable.please.retry.later")],
};
export function oauthDescription(code: string, lang: McpLanguage): string {
  return oauthDescriptions[code]?.[lang === 'fr' ? 0 : 1] ?? oauthDescriptions.temporarily_unavailable[lang === 'fr' ? 0 : 1];
}
export function mcpUiError(error: unknown, lang: McpLanguage = DEFAULT_LANG): string {
  if (error instanceof Error) {
    if (['AbortError','TimeoutError'].includes(error.name)) return translate(lang, "mcp.localization.the.server.is.taking.too.long.check.the");
    if (['TypeError','NetworkError','SyntaxError'].includes(error.name)) return translate(lang, "mcp.localization.unable.to.reach.the.service.or.read.its");
    if (Object.hasOwn(oauthDescriptions, error.message)) return oauthDescription(error.message, lang);
    return mcpText(error.message, lang);
  }
  return oauthDescription('temporarily_unavailable', lang);
}
/** Translate system feedback only; never traverse or translate user prompt bodies. */
export function localizeMcpFeedback(result: unknown, lang: McpLanguage): unknown {
  if (!result || typeof result !== 'object' || Array.isArray(result)) return result;
  const value = result as Record<string, unknown>;
  return { ...value, ...(typeof value.message === 'string' ? { message: mcpText(value.message, lang) } : {}),
    ...(value.result && typeof value.result === 'object' && 'error' in value.result && typeof value.result.error === 'string'
      ? { result: { ...value.result, error: mcpText(value.result.error, lang) } } : {}) };
}
