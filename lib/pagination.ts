export interface Pagination { page: number; pageSize: number; total: number; totalPages: number }
export function positiveInteger(value: unknown, fallback: number, maximum = 1_000_000): number {
  const number = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
  return Number.isSafeInteger(number) && number > 0 ? Math.min(number, maximum) : fallback;
}
export function paginationFor(total: number, page: number, pageSize: number): Pagination {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  return { page: Math.min(positiveInteger(page, 1), totalPages), pageSize, total, totalPages };
}
export function paginationItems(page: number, totalPages: number): (number | 'gap')[] {
  const pages = Array.from(new Set([1, page - 1, page, page + 1, totalPages])).filter(p => p > 0 && p <= totalPages).sort((a, b) => a - b);
  const items: (number | 'gap')[] = [];
  pages.forEach((p, i) => { if (i && p > pages[i - 1] + 1) items.push('gap'); items.push(p); });
  return items;
}
