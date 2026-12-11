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
  'Origin refused.': 'Origine refusée.',
  'Service unavailable.': 'Service indisponible.',
  'Service temporarily unavailable.': 'Service temporairement indisponible.',
  'Accept must include application/json and text/event-stream.': 'L’en-tête Accept doit inclure application/json et text/event-stream.',
  'Expected application/json.': 'Le contenu doit être au format application/json.',
  'Unsupported protocol version.': 'Version du protocole non prise en charge.',
  'Request too large.': 'Requête trop volumineuse.',
  'Invalid JSON.': 'Contenu JSON invalide.',
  'Invalid request.': 'Requête invalide.',
  'Invalid parameters.': 'Paramètres invalides.',
  'Invalid initialization.': 'Initialisation invalide.',
  'Method not found.': 'Méthode introuvable.',
  'Unknown tool.': 'Outil inconnu.',
  'Arguments must be an object.': 'Les arguments doivent être un objet.',
  'Unsupported argument.': 'Argument non pris en charge.',
  'Invalid integer argument.': 'Argument entier invalide.',
  'Invalid argument.': 'Argument invalide.',
  'Missing required argument.': 'Un argument obligatoire est manquant.',
  'Axly is temporarily unavailable. Please retry later.': 'Axly est temporairement indisponible. Réessayez plus tard.',
  'Insufficient permission.': 'Vous ne disposez pas des droits nécessaires.',
  'Insufficient scope': 'Les droits accordés ne permettent pas cette action.',
  'This write permission was not authorized.': 'Ce droit d’écriture n’a pas été autorisé.',
  'Prompt inaccessible. Private drafts require private:read.': 'Prompt inaccessible. L’accès aux prompts privés et aux brouillons nécessite le droit private:read.',
  'You must belong to the selected team.': 'Vous devez appartenir à l’équipe sélectionnée.',
  'Provide at least one content change.': 'Indiquez au moins une modification du contenu.',
  'Prompt changed. Read the current revision before preparing this action.': 'Le prompt a changé. Consultez sa version actuelle avant de préparer cette action.',
  'Nothing has been changed. Ask the user to review and approve this exact action in Axly, then check get_mcp_action.': 'Aucune modification n’a été effectuée. Demandez à l’utilisateur de vérifier et confirmer cette action dans Axly, puis consultez son résultat avec get_mcp_action.',
  'Action inaccessible.': 'Action inaccessible.',
  'Connection expired or revoked.': 'La connexion a expiré ou a été révoquée.',
  'Prompt changed or access revoked. Prepare a new action.': 'Le prompt a changé ou votre accès a été révoqué. Préparez une nouvelle action.',
  'Invalid decision.': 'Décision invalide.',
  'This action was already processed or expired.': 'Cette action a déjà été traitée ou a expiré.',
  'Execution result uncertain. Check the prompt in Axly; do not retry automatically.': 'Le résultat de l’action est incertain. Vérifiez le prompt dans Axly ; ne relancez pas automatiquement l’action.',
  'Teams access is not authorized.': 'L’accès à Axly Teams n’est pas autorisé.',
  'This workspace was not authorized for this connection.': 'Cet espace de travail n’a pas été autorisé pour cette connexion.',
  'Viewer access is read only.': 'Le rôle Lecteur est limité à la consultation.',
  'An active Teams subscription is required.': 'Un abonnement Axly Teams actif est nécessaire.',
  'Invalid category.': 'Catégorie invalide.',
  'This category does not exist.': 'Cette catégorie n’existe pas.',
  'This category is awaiting validation.': 'Cette catégorie est en attente de validation.',
  'This model does not exist.': 'Ce modèle n’existe pas.',
  'This model is awaiting validation.': 'Ce modèle est en attente de validation.',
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
  create_prompt: 'Préparer un brouillon dans l’espace indiqué. Sa création exige une confirmation humaine sur le lien Axly fourni.',
  update_prompt: 'Préparer la modification d’un de mes prompts à partir de sa révision actuelle. Une confirmation humaine dans Axly est nécessaire.',
  publish_prompt: 'Préparer la publication d’un de mes prompts dans l’espace et pour l’audience indiqués. Aucun transfert entre espaces. Une confirmation humaine dans Axly est nécessaire.',
  get_mcp_action: 'Consulter le résultat d’une action préparée. Ne pas relancer une action en cours d’exécution.',
};
const oauthDescriptions: Record<string, [string, string]> = {
  login_required: ['Connectez-vous à votre compte Axly.', 'Sign in to your Axly account.'],
  https_required: ['La connexion des assistants nécessite une adresse HTTPS en production.', 'Assistant connections require HTTPS in production.'],
  server_not_configured: ['L’adresse publique d’Axly doit être configurée.', 'The public Axly URL must be configured.'],
  invalid_request: ['La demande est invalide ou a expiré. Relancez la connexion depuis votre assistant.', 'The request is invalid or expired. Start again from your assistant.'],
  invalid_scope: ['Vérifiez les droits et les entreprises sélectionnés.', 'Check the selected permissions and organizations.'],
  invalid_redirect_uri: ['L’adresse de retour de l’assistant n’est pas autorisée.', 'The assistant redirect URL is not authorized.'],
  invalid_client_metadata: ['Les informations d’enregistrement de l’assistant sont invalides.', 'The assistant registration details are invalid.'],
  invalid_grant: ['L’autorisation est invalide, expirée ou déjà utilisée. Reconnectez l’assistant.', 'The authorization is invalid, expired or already used. Reconnect your assistant.'],
  invalid_target: ['La ressource demandée n’est pas autorisée.', 'The requested resource is not authorized.'],
  invalid_token: ['La connexion a expiré ou a été révoquée. Reconnectez votre assistant.', 'The connection expired or was revoked. Reconnect your assistant.'],
  insufficient_scope: ['Les droits accordés ne permettent pas cette action.', 'The granted permissions do not allow this action.'],
  slow_down: ['Trop de demandes. Patientez avant de réessayer.', 'Too many requests. Wait before trying again.'],
  registration_unavailable: ['L’enregistrement des assistants est temporairement indisponible.', 'Assistant registration is temporarily unavailable.'],
  origin_refused: ['Origine refusée.', 'Origin refused.'],
  unsupported_grant_type: ['Ce type d’autorisation n’est pas pris en charge.', 'This grant type is not supported.'],
  temporarily_unavailable: ['Le service est temporairement indisponible. Réessayez plus tard.', 'The service is temporarily unavailable. Please retry later.'],
};
export function oauthDescription(code: string, lang: McpLanguage): string {
  return oauthDescriptions[code]?.[lang === 'fr' ? 0 : 1] ?? oauthDescriptions.temporarily_unavailable[lang === 'fr' ? 0 : 1];
}
export function mcpUiError(error: unknown, lang: McpLanguage = DEFAULT_LANG): string {
  if (error instanceof Error) {
    if (['AbortError','TimeoutError'].includes(error.name)) return lang === 'fr' ? 'Le serveur met trop de temps à répondre. Vérifiez le résultat de l’action avant de réessayer.' : 'The server is taking too long. Check the action result before trying again.';
    if (['TypeError','NetworkError','SyntaxError'].includes(error.name)) return lang === 'fr' ? 'Impossible de joindre le service ou de lire sa réponse. Réessayez dans un instant.' : 'Unable to reach the service or read its response. Please retry shortly.';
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
