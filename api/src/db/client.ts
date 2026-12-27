import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.js';

export interface Db {
  pool: Pool;
  db: ReturnType<typeof createDrizzle>;
}

function createDrizzle(pool: Pool) {
  return drizzle(pool, { schema });
}

/** Drizzle client type injected into services and route factories. */
export type Database = ReturnType<typeof createDrizzle>;

/**
 * Creates the process-wide Postgres pool and Drizzle client.
 *
 * Railway/managed Postgres and the local compose container both speak plain
 * `pg`; no driver-specific escape hatches are used here so the service can
 * move to Hyperdrive/Neon later without schema changes.
 */
export function createDb(databaseUrl: string): Db {
  const pool = new Pool({
    connectionString: databaseUrl,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

  return { pool, db: createDrizzle(pool) };
}

/** Liveness probe used by `GET /health`; throws if Postgres is unreachable. */
export async function pingDb(pool: Pool): Promise<void> {
  await pool.query('select 1');
}
