import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Client, Pool } from 'pg';
import { createDb, type Database } from '../../src/db/client.js';

export const DEFAULT_TEST_DATABASE_URL =
  'postgres://bluetape:bluetape@localhost:5432/bluetape_test';

const MIGRATIONS_DIR = fileURLToPath(
  new URL('../../src/db/migrations/', import.meta.url),
);

/** Tables in child-to-parent order; CASCADE handles the rest. */
const TABLES = [
  'deletion_requests',
  'content_translations',
  'api_keys',
  'user_profiles',
  'grocery_items',
  'routine_completions',
  'tasks',
  'routines',
  'links',
  'pages',
  'files',
  'pending_files',
  'family_members',
  'families',
  'users',
];

export interface TestDatabase {
  db: Database;
  pool: Pool;
  /** Empties every domain table; called between tests. */
  reset: () => Promise<void>;
  close: () => Promise<void>;
}

function testDatabaseUrl(): string {
  return process.env.TEST_DATABASE_URL?.trim() || DEFAULT_TEST_DATABASE_URL;
}

/**
 * Creates the test database when missing. The `bluetape` superuser from the
 * L0 compose file can create databases, so a fresh checkout needs no manual
 * `createdb` step.
 */
async function ensureDatabase(databaseUrl: string): Promise<void> {
  const url = new URL(databaseUrl);
  const databaseName = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(databaseName)) {
    throw new Error(`Unsafe test database name: ${databaseName}`);
  }
  // The helper drops the public schema; refuse anything that does not look
  // like a dedicated test database so a copied URL cannot wipe dev data.
  if (!/test/i.test(databaseName)) {
    throw new Error(
      `Refusing to reset non-test database "${databaseName}" (set TEST_DATABASE_URL to a *_test database)`,
    );
  }

  const adminUrl = new URL(databaseUrl);
  adminUrl.pathname = '/postgres';
  const admin = new Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  try {
    const result = await admin.query(
      'select 1 from pg_database where datname = $1',
      [databaseName],
    );
    if (result.rowCount === 0) {
      // Identifiers cannot be parameterized; the regex above makes this safe.
      await admin.query(`create database "${databaseName}"`);
    }
  } finally {
    await admin.end();
  }
}

async function migrate(pool: Pool): Promise<void> {
  // Start from a clean schema so repeated runs always apply every migration
  // from scratch instead of depending on the previous run's state.
  await pool.query('drop schema if exists public cascade');
  await pool.query('create schema public');

  const files = (await readdir(MIGRATIONS_DIR))
    .filter((file) => file.endsWith('.sql'))
    .sort();

  for (const file of files) {
    const sql = await readFile(`${MIGRATIONS_DIR}${file}`, 'utf8');
    const statements = sql
      .split('--> statement-breakpoint')
      .map((statement) => statement.trim())
      .filter(Boolean);
    for (const statement of statements) {
      await pool.query(statement);
    }
  }
}

export async function createTestDatabase(): Promise<TestDatabase> {
  const databaseUrl = testDatabaseUrl();
  await ensureDatabase(databaseUrl);

  const { pool, db } = createDb(databaseUrl);

  try {
    await migrate(pool);
  } catch (error) {
    await pool.end();
    throw error;
  }

  return {
    db,
    pool,
    async reset() {
      await pool.query(
        `truncate table ${TABLES.join(', ')} restart identity cascade`,
      );
    },
    async close() {
      await pool.end();
    },
  };
}
