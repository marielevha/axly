/** Portable JSON format. Ownership, publication and access fields are never imported. */
export const PROMPT_IMPORT_BYTES = 256 * 1024;
export const PROMPT_IMPORT_LIMIT = 20;
export const PROMPT_IMPORT_EXAMPLE = { prompts: [{ title: 'Summarize a document', body: 'Summarize {document} in three bullet points.', description: 'A short, reusable summary.', tags: ['writing'] }] };
export function parsePromptImport(value: unknown) {
  const list = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>).prompts : value;
  if (!Array.isArray(list) || !list.length || list.length > PROMPT_IMPORT_LIMIT) throw new Error('PromptImport.invalid');
  return list.map((item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('PromptImport.invalid');
    const row = item as Record<string, unknown>;
    const text = (key: string, maximum: number, required = false) => {
      const raw = row[key];
      if (raw === undefined && !required) return '';
      if (typeof raw !== 'string' || raw.trim().length > maximum || (required && !raw.trim())) throw new Error('PromptImport.invalid');
      return raw.trim();
    };
    if (row.tags !== undefined && (!Array.isArray(row.tags) || row.tags.length > 8 || row.tags.some(tag => typeof tag !== 'string' || tag.length > 50))) throw new Error('PromptImport.invalid');
    return { title: text('title', 120, true), body: text('body', 20000, true), description: text('description', 2000), tags: (row.tags ?? []) as string[] };
  });
}
