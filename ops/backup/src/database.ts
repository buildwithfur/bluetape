import pg from 'pg';
import { sha256 } from './crypto.ts';
import { exec } from './exec.ts';

export interface DatabaseInventory {
  /** Row count and content hash of every table, by qualified name. */
  tables: Record<string, { rows: number; sha256: string }>;
  /** Hash of every column, constraint and index definition. */
  schema: string;
  sequences: Record<string, string | null>;
}

const USER_SCHEMAS = `nspname NOT LIKE 'pg\\_%' AND nspname <> 'information_schema'`;

async function connect(url: string): Promise<pg.Client> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  return client;
}

async function takeInventory(client: pg.Client): Promise<DatabaseInventory> {
  await client.query(`SET LOCAL TIME ZONE 'UTC'`);

  const tables: DatabaseInventory['tables'] = {};
  const names = await client.query<{ label: string; target: string }>(`
    SELECT nspname || '.' || relname AS label, format('%I.%I', nspname, relname) AS target
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE relkind = 'r' AND ${USER_SCHEMAS} ORDER BY 1`);
  for (const { label, target } of names.rows) {
    const { rows } = await client.query<{ rows: string; sha256: string }>(`
      SELECT count(*) AS rows,
        encode(sha256(coalesce(string_agg(hash, ''::bytea ORDER BY hash), ''::bytea)), 'hex') AS sha256
      FROM (SELECT sha256(convert_to(t::text, 'UTF8')) AS hash FROM ${target} t) hashes`);
    tables[label] = { rows: Number(rows[0]!.rows), sha256: rows[0]!.sha256 };
  }

  const definitions = await client.query<{ definition: string }>(`
    SELECT concat_ws(' ', nspname, relname, attname, format_type(atttypid, atttypmod),
      attnotnull, pg_get_expr(adbin, adrelid)) AS definition
    FROM pg_attribute a JOIN pg_class c ON c.oid = attrelid JOIN pg_namespace n ON n.oid = relnamespace
    LEFT JOIN pg_attrdef d ON adrelid = attrelid AND adnum = attnum
    WHERE relkind = 'r' AND attnum > 0 AND NOT attisdropped AND ${USER_SCHEMAS}
    UNION ALL
    SELECT concat_ws(' ', nspname, conrelid::regclass, conname, pg_get_constraintdef(k.oid))
    FROM pg_constraint k JOIN pg_namespace n ON n.oid = connamespace WHERE ${USER_SCHEMAS}
    UNION ALL
    SELECT pg_get_indexdef(indexrelid)
    FROM pg_index JOIN pg_class c ON c.oid = indrelid JOIN pg_namespace n ON n.oid = relnamespace
    WHERE ${USER_SCHEMAS}`);

  const sequences = await client.query<{ name: string; last_value: string | null }>(
    `SELECT schemaname || '.' || sequencename AS name, last_value FROM pg_sequences ORDER BY 1`,
  );

  return {
    tables,
    schema: sha256(definitions.rows.map((row) => row.definition).sort().join('\n')),
    sequences: Object.fromEntries(sequences.rows.map((row) => [row.name, row.last_value])),
  };
}

/** Dumps the database and describes its contents, both from one moment in time. */
export async function dumpDatabase(url: string) {
  const client = await connect(url);
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const { rows } = await client.query<{ snapshot: string; taken_at: Date }>(
      'SELECT pg_export_snapshot() AS snapshot, now() AS taken_at',
    );
    const { snapshot, taken_at: takenAt } = rows[0]!;
    const inventory = await takeInventory(client);
    const photoKeys = await client.query<{ key: string }>('SELECT key FROM public.files');
    const dump = await exec('pg_dump', ['--format=custom', `--snapshot=${snapshot}`, `--dbname=${url}`]);
    return { dump, inventory, takenAt, photoKeys: photoKeys.rows.map((row) => row.key) };
  } finally {
    await client.end();
  }
}

/** Loads a dump into an empty database. A database with any table is refused. */
export async function restoreDatabase(url: string, dump: Buffer): Promise<void> {
  const client = await connect(url);
  try {
    const { rowCount } = await client.query(`
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE relkind = 'r' AND ${USER_SCHEMAS} LIMIT 1`);
    if (rowCount) throw new Error('The target database is not empty; restore only into a new one');
  } finally {
    await client.end();
  }
  await exec(
    'pg_restore',
    ['--no-owner', '--no-acl', '--exit-on-error', '--single-transaction', `--dbname=${url}`],
    dump,
  );
}

export async function readInventory(url: string): Promise<DatabaseInventory> {
  const client = await connect(url);
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    return await takeInventory(client);
  } finally {
    await client.end();
  }
}
