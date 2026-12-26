import { attachDatabasePool } from "@vercel/functions";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export function createDb(connectionString: string): { db: Db; pool: Pool } {
  const pool = new Pool({ connectionString, max: 5 });
  return { db: drizzle(pool, { schema }), pool };
}

// Reuse one pool across hot reloads in development.
const globalForDb = globalThis as unknown as { assassinDb?: Db };

export function getDb(): Db {
  if (!globalForDb.assassinDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    const { db, pool } = createDb(url);
    // On Vercel, closes idle connections before the function is suspended. A no-op elsewhere.
    attachDatabasePool(pool);
    globalForDb.assassinDb = db;
  }
  return globalForDb.assassinDb;
}
