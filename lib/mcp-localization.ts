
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
  [translate('en', 'McpCategories.proposed')]: translate('fr', 'McpCategories.proposed'),
  [translate('en', 'McpCategories.reused')]: translate('fr', 'McpCategories.reused'),
  [translate('en', 'McpDrafts.saved')]: translate('fr', 'McpDrafts.saved'),
  [translate('en', 'McpDrafts.changed')]: translate('fr', 'McpDrafts.changed'),
  [translate('en', "lib.mailhttp.origin.refused")]: translate('fr', "lib.mailhttp.origin.refused"),
  [translate('en', "ui.client.unavailable")]: translate('fr', "lib.mcplocalization.service.unavailable"),
  [translate('en', "lib.mcplocalization.service.temporarily.unavailable")]: translate('fr', "lib.mcplocalization.service.temporarily.unavailable"),
  [translate('en', "lib.mcplocalization.accept.must.include.application.json.and.text.event")]: translate('fr', "lib.mcplocalization.accept.must.include.application.json.and.text.event"),
  [translate('en', "lib.mcplocalization.expected.application.json")]: translate('fr', "lib.mcplocalization.expected.application.json"),
  [translate('en', "lib.mcplocalization.unsupported.protocol.version")]: translate('fr', "lib.mcplocalization.unsupported.protocol.version"),
  [translate('en', "lib.mailhttp.request.too.large")]: translate('fr', "lib.mailhttp.request.too.large"),
  [translate('en', "server.messages.invalid.json")]: translate('fr', "lib.mcplocalization.invalid.json"),
  [translate('en', "auth.errors.request")]: translate('fr', "ai.models.invalid.request"),
  [translate('en', "lib.mcplocalization.invalid.parameters")]: translate('fr', "lib.mcplocalization.invalid.parameters"),
  [translate('en', "lib.mcplocalization.invalid.initialization")]: translate('fr', "lib.mcplocalization.invalid.initialization"),
  [translate('en', "lib.mcplocalization.method.not.found")]: translate('fr', "lib.mcplocalization.method.not.found"),
  [translate('en', "lib.mcplocalization.unknown.tool")]: translate('fr', "lib.mcplocalization.unknown.tool"),
  [translate('en', "lib.mcplocalization.arguments.must.be.an.object")]: translate('fr', "lib.mcplocalization.arguments.must.be.an.object"),
  [translate('en', "lib.mcplocalization.unsupported.argument")]: translate('fr', "lib.mcplocalization.unsupported.argument"),
  [translate('en', "lib.mcplocalization.invalid.integer.argument")]: translate('fr', "lib.mcplocalization.invalid.integer.argument"),
  [translate('en', "lib.mcplocalization.invalid.argument")]: translate('fr', "lib.mcplocalization.invalid.argument"),
  [translate('en', "lib.mcplocalization.missing.required.argument")]: translate('fr', "lib.mcplocalization.missing.required.argument"),
  [translate('en', "lib.mcplocalization.axly.is.temporarily.unavailable.please.retry.later")]: translate('fr', "lib.mcplocalization.axly.is.temporarily.unavailable.please.retry.later"),
  [translate('en', "lib.mcplocalization.insufficient.permission")]: translate('fr', "lib.mcplocalization.insufficient.permission"),
  [translate('en', "lib.mcplocalization.insufficient.scope")]: translate('fr', "lib.mcplocalization.insufficient.scope"),
  [translate('en', "lib.mcplocalization.this.write.permission.was.not.authorized")]: translate('fr', "lib.mcplocalization.this.write.permission.was.not.authorized"),
  [translate('en', "lib.mcplocalization.prompt.inaccessible.private.drafts.require.private.read")]: translate('fr', "lib.mcplocalization.prompt.inaccessible.private.drafts.require.private.read"),
  [translate('en', "lib.mcplocalization.you.must.belong.to.the.selected.team")]: translate('fr', "lib.mcplocalization.you.must.belong.to.the.selected.team"),
  [translate('en', "lib.mcplocalization.provide.at.least.one.content.change")]: translate('fr', "lib.mcplocalization.provide.at.least.one.content.change"),
  [translate('en', "lib.mcplocalization.prompt.changed.read.the.current.revision.before.preparing")]: translate('fr', "lib.mcplocalization.prompt.changed.read.the.current.revision.before.preparing"),
  [translate('en', "lib.mcplocalization.nothing.has.been.changed.ask.the.user.to")]: translate('fr', "lib.mcplocalization.nothing.has.been.changed.ask.the.user.to"),
  [translate('en', "lib.mcplocalization.action.inaccessible")]: translate('fr', "lib.mcplocalization.action.inaccessible"),
  [translate('en', "lib.mcplocalization.connection.expired.or.revoked")]: translate('fr', "lib.mcplocalization.connection.expired.or.revoked"),
  [translate('en', "lib.mcplocalization.prompt.changed.or.access.revoked.prepare.a.new")]: translate('fr', "lib.mcplocalization.prompt.changed.or.access.revoked.prepare.a.new"),
  [translate('en', "lib.mcplocalization.invalid.decision")]: translate('fr', "lib.mcplocalization.invalid.decision"),
  [translate('en', "lib.mcplocalization.this.action.was.already.processed.or.expired")]: translate('fr', "lib.mcplocalization.this.action.was.already.processed.or.expired"),
  [translate('en', "lib.mcplocalization.execution.result.uncertain.check.the.prompt.in.axly")]: translate('fr', "lib.mcplocalization.execution.result.uncertain.check.the.prompt.in.axly"),
  [translate('en', "lib.mcplocalization.teams.access.is.not.authorized")]: translate('fr', "lib.mcplocalization.teams.access.is.not.authorized"),
  [translate('en', "lib.mcplocalization.this.workspace.was.not.authorized.for.this.connection")]: translate('fr', "lib.mcplocalization.this.workspace.was.not.authorized.for.this.connection"),
  [translate('en', "lib.mcplocalization.viewer.access.is.read.only")]: translate('fr', "lib.mcplocalization.viewer.access.is.read.only"),
  [translate('en', "lib.mcplocalization.an.active.teams.subscription.is.required")]: translate('fr', "lib.mcplocalization.an.active.teams.subscription.is.required"),
  [translate('en', "category.access.invalid.category")]: translate('fr', "category.access.invalid.category"),
  [translate('en', "category.access.this.category.does.not.exist")]: translate('fr', "lib.mcplocalization.this.category.does.not.exist"),
  [translate('en', "category.access.this.category.is.awaiting.validation")]: translate('fr', "category.access.this.category.is.awaiting.validation"),
  [translate('en', "ai.models.this.model.does.not.exist")]: translate('fr', "lib.mcplocalization.this.model.does.not.exist"),
  [translate('en', "ai.models.this.model.is.awaiting.validation")]: translate('fr', "ai.models.this.model.is.awaiting.validation"),
};
export function mcpText(value: string, lang: McpLanguage): string { return lang === 'fr' ? messages[value] ?? value : value; }
export const toolDescriptionsFr: Record<string, string> = {
  propose_category: translate('fr', 'McpCategories.proposeDescription'),
  search_prompts: translate('fr', "mcp.tools.search_prompts.description"),
  get_prompt: translate('fr', "mcp.tools.get_prompt.description"),
  list_categories: translate('fr', 'McpCategories.listDescription'),
  get_top_prompts: translate('fr', "mcp.tools.get_top_prompts.description"),
  get_random_prompt: translate('fr', "mcp.tools.get_random_prompt.description"),
  list_my_prompts: translate('fr', "mcp.tools.list_my_prompts.description"),
  get_my_prompt: translate('fr', "mcp.tools.get_my_prompt.description"),
  list_my_favorites: translate('fr', "mcp.tools.list_my_favorites.description"),
  list_my_collections: translate('fr', "mcp.tools.list_my_collections.description"),
  get_my_collection: translate('fr', "mcp.tools.get_my_collection.description"),
  list_workspaces: translate('fr', "mcp.tools.list_workspaces.description"),
  list_workspace_prompts: translate('fr', "mcp.tools.list_workspace_prompts.description"),
  get_workspace_prompt: translate('fr', "mcp.tools.get_workspace_prompt.description"),
  list_workspace_teams: translate('fr', "mcp.tools.list_workspace_teams.description"),
  list_workspace_categories: translate('fr', 'McpCategories.teamsListDescription'),
  create_prompt: translate('fr', 'McpDrafts.createDescription'),
  update_prompt: translate('fr', 'McpDrafts.updateDescription'),
  publish_prompt: translate('fr', "mcp.tools.publish_prompt.description"),
  get_mcp_action: translate('fr', "mcp.tools.get_mcp_action.description"),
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
