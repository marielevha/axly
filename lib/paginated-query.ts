import { db } from './db';
import { sql, type SQL } from 'drizzle-orm';
import { paginationFor, positiveInteger } from './pagination';
import { pageSizeFor, type PaginationKey } from './pagination-config';

/** Count and page the exact same authorized query, including tenant restrictions. */
export async function paginateQuery<T extends Record<string, unknown>>(query: SQL, req: Request, key: PaginationKey, parameter = 'page') {
  const size = pageSizeFor(key);
  const count = await db.execute<{ total: number }>(sql`SELECT count(*)::int AS total FROM (${query}) counted`);
  const pagination = paginationFor(Number(count.rows[0]?.total ?? 0), positiveInteger(new URL(req.url).searchParams.get(parameter), 1), size);
  const result = await db.execute<T>(sql`${query} LIMIT ${size} OFFSET ${(pagination.page - 1) * size}`);
  return { rows: result.rows, pagination };
}
