import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import { databaseProvider } from './database-config';
import { SqlitePool } from './sqlite-pool';
import { activeWorkspace } from './workspace-context';

declare global {
  // eslint-disable-next-line no-var
  var __pgPool: Pool | undefined;
  var __sqlitePool: SqlitePool | undefined;
}

export function getIdentityPool(): Pool {
  if (databaseProvider === 'sqlite') {
    global.__sqlitePool ??= new SqlitePool();
    return global.__sqlitePool as unknown as Pool;
  }
  global.__pgPool ??= new Pool({ connectionString: resolveProjectConnectionString(process.env.DATABASE_URL) });
  return global.__pgPool;
}

export function getDatabasePool(): Pool { return activeWorkspace()?.pool ?? getIdentityPool(); }

function resolveProjectConnectionString(url: string | undefined): string {
  if (!url) {
    throw new Error("DATABASE_URL is not set. This app's Axly-managed database is not configured.");
  }
  let dbName: string;
  try {
    dbName = new URL(url).pathname.replace(/^\//, "").split("?")[0];
  } catch {
    throw new Error("DATABASE_URL is malformed.");
  }
  if (!dbName.startsWith("proj_")) {
    throw new Error(
      "Refusing to connect: DATABASE_URL points at \"" + dbName + "\", not this project's database (a proj_* database is expected). This usually means an inherited or misconfigured DATABASE_URL."
    );
  }
  return url;
}

// Create the pool/client lazily on first use. Building this at module load would
// throw during `next build` — the "Collecting page data" phase evaluates every
// route module, and DATABASE_URL is a runtime-only env that is absent at build time.
function createDb() {
  const pool = getDatabasePool();
  return drizzle(pool, { schema });
}

const databases = new WeakMap<Pool, ReturnType<typeof createDb>>();

export const db = new Proxy({} as ReturnType<typeof createDb>, {
  get(_target, prop) {
    const pool = getDatabasePool();
    let _db = databases.get(pool);
    if (!_db) { _db = createDb(); databases.set(pool, _db); }
    return _db[prop as keyof typeof _db];
  },
});
