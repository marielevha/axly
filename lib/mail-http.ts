import { mcpLanguage } from '@/lib/mcp-localization';
export class MailRequestError extends Error { constructor(message: string, public status = 400) { super(message); } }
export async function readMailJson(req: Request, maximum = 2048): Promise<Record<string, unknown>> {
  if (req.headers.get('content-type')?.split(';')[0] !== 'application/json') throw new MailRequestError('Invalid request.', 415);
  const reader = req.body?.getReader(); if (!reader) throw new MailRequestError('Invalid request.');
  const chunks: Uint8Array[] = []; let size = 0;
  while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > maximum) { await reader.cancel(); throw new MailRequestError('Request too large.', 413); } chunks.push(value); }
  try { const data = JSON.parse(Buffer.concat(chunks).toString('utf8')); if (!data || Array.isArray(data) || typeof data !== 'object') throw Error(); return data; } catch { throw new MailRequestError('Invalid request.'); }
}
export function mailApiText(req: Request, english: string): string {
  if (mcpLanguage(req) !== 'fr') return english;
  const translations: Record<string, string> = {
    'Authentication required.': 'Connectez-vous pour continuer.', 'Global administrator access required.': 'Accès réservé aux administrateurs globaux.',
    'Origin refused.': 'Origine refusée.', 'Invalid request.': 'Requête invalide.', 'Request too large.': 'Requête trop volumineuse.',
    'Invalid action.': 'Action invalide.', 'Invalid filter.': 'Filtre invalide.', 'Invalid preferences.': 'Préférences invalides.',
    'Invalid email address.': 'Adresse e-mail invalide.', 'Too many test requests. Please wait.': 'Trop de demandes de test. Patientez avant de réessayer.',
    'Email administration temporarily unavailable.': 'L’administration des e-mails est temporairement indisponible.',
    'Email preferences temporarily unavailable.': 'Les préférences d’e-mail sont temporairement indisponibles.',
  };
  return translations[english] ?? english;
}
