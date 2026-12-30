import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

declare global {
  // eslint-disable-next-line no-var
  var __yogiPgPool: Pool | undefined;
  // eslint-disable-next-line no-var
  var __yogiDb: NodePgDatabase<typeof schema> | undefined;
}

export function getPool(): Pool {
  if (!globalThis.__yogiPgPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not configured");
    globalThis.__yogiPgPool = new Pool({
      connectionString,
      max: 4,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 15_000,
    });
  }
  return globalThis.__yogiPgPool;
}

export function getDb(): NodePgDatabase<typeof schema> {
  if (!globalThis.__yogiDb) {
    globalThis.__yogiDb = drizzle(getPool(), { schema });
  }
  return globalThis.__yogiDb;
}
