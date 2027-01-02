/**
 * Verify a Convex → Postgres + R2 cutover.
 *
 * Checks, in order:
 *   1. exact per-table row counts against the transformed export
 *   2. every foreign key in the Postgres schema actually resolves
 *   3. duplicate (family_id, slug) pairs
 *   4. sampled row field hashes (export row vs Postgres row)
 *   5. up to 20 image objects via R2 HEAD (or local export files as a fallback)
 *
 * Exit code 0 only when there are no issues. Checks that cannot run (for
 * example R2 is not configured) are reported as warnings, never silently
 * treated as passes.
 *
 * Usage:
 *   DATABASE_URL=... R2_ENDPOINT=... R2_BUCKET=... \
 *     R2_ACCESS_KEY_ID=... R2_SECRET_ACCESS_KEY=... \
 *     npx tsx api/scripts/verify-parity.ts \
 *       --in backups/2026-11-06/export --user-map backups/2026-11-06/user-map.json
 */

import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HeadObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Pool, types } from 'pg';

// pg returns bigint as a string; the verifier's hashes compare the exported
// number with the DB value. All timestamps/sizes here are well below 2^53.
types.setTypeParser(20, (value) => Number(value));
import {
  TABLE_ORDER,
  TABLE_SPECS,
  buildPlan,
  loadExport,
  r2ConfigFromEnv,
  readUserMapFile,
  type MigrationPlan,
  type PlannedFile,
  type TableName,
} from './import-convex.js';

export interface DuplicateSlug {
  familyId: string;
  slug: string;
  count: number;
}

export interface ForeignKeyViolation {
  constraint: string;
  childTable: string;
  childColumn: string;
  parentTable: string;
  parentColumn: string;
  missing: number;
}

export interface ParityDb {
  count(table: TableName): Promise<number>;
  duplicateSlugs(): Promise<DuplicateSlug[]>;
  foreignKeyViolations(): Promise<ForeignKeyViolation[]>;
  fetchRows(
    table: TableName,
    ids: string[],
    columns: readonly string[],
  ): Promise<Map<string, Record<string, unknown>>>;
}

export interface ImageProbe {
  mode: 'r2' | 'local';
  probe(file: PlannedFile): Promise<{ ok: boolean; detail?: string }>;
}

export interface ParityIssue {
  code:
    | 'count_mismatch'
    | 'duplicate_slug'
    | 'fk_violation'
    | 'row_missing'
    | 'row_hash_mismatch'
    | 'image_missing';
  message: string;
}

export interface ParityReport {
  ok: boolean;
  issues: ParityIssue[];
  warnings: string[];
  counts: Array<{ table: TableName; expected: number; actual: number }>;
  duplicateSlugs: DuplicateSlug[];
  foreignKeyViolations: ForeignKeyViolation[];
  hashes: Array<{
    table: TableName;
    sampled: number;
    mismatches: string[];
  }>;
  images: Array<{
    key: string;
    mode: 'r2' | 'local';
    ok: boolean;
    detail?: string;
  }>;
}

export interface VerifyOptions {
  imageSampleSize?: number;
  /** Skip the image check (only for diagnostics). */
  skipImages?: boolean;
}

const canonical = (value: unknown): string => {
  if (value === null || value === undefined) return '<null>';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return `<number:${String(value)}>`;
    // Convex timestamps are fractional milliseconds; Postgres stores bigint ms.
    return String(Math.round(value));
  }
  if (typeof value === 'string') return value;
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return String(value.getTime());
  return JSON.stringify(value);
};

export function hashRow(
  table: TableName,
  id: string,
  values: Record<string, unknown>,
  columns: readonly string[],
): string {
  const payload = columns
    .map((column) => `${column}=${canonical(values[column])}`)
    .join('\u0000');
  return createHash('sha256')
    .update(`${table}\u0000${id}\u0000${payload}`)
    .digest('hex');
}

/** Deterministic evenly-spaced sample; keeps verification cheap on big tables. */
export function sampleRows<T>(rows: T[], limit: number): T[] {
  if (limit <= 0 || rows.length === 0) return [];
  if (rows.length <= limit) return [...rows];
  const selected: T[] = [];
  const step = rows.length / limit;
  for (let index = 0; index < limit; index += 1) {
    selected.push(rows[Math.floor(index * step)]);
  }
  return selected;
}

export async function verifyParity(
  plan: MigrationPlan,
  db: ParityDb,
  imageProbe: ImageProbe | null,
  options: VerifyOptions = {},
): Promise<ParityReport> {
  const issues: ParityIssue[] = [];
  const warnings: string[] = [];
  const counts: ParityReport['counts'] = [];

  for (const table of TABLE_ORDER) {
    const expected = plan.counts[table];
    const actual = await db.count(table);
    counts.push({ table, expected, actual });
    if (expected !== actual) {
      issues.push({
        code: 'count_mismatch',
        message: `${table}: expected ${expected} row(s), found ${actual}`,
      });
    }
  }

  if (plan.unmappedUsers.length > 0) {
    warnings.push(
      `${plan.unmappedUsers.length} Convex user(s) had no Clerk mapping and were not imported: ${plan.unmappedUsers.join(', ')}`,
    );
  }
  if (plan.skippedStorageIds.length > 0) {
    warnings.push(
      `${plan.skippedStorageIds.length} unreferenced storage object(s) were not uploaded: ${plan.skippedStorageIds.join(', ')}`,
    );
  }

  const duplicateSlugs = await db.duplicateSlugs();
  for (const duplicate of duplicateSlugs) {
    issues.push({
      code: 'duplicate_slug',
      message: `pages: duplicate (family_id, slug) (${duplicate.familyId}, ${duplicate.slug}) ×${duplicate.count}`,
    });
  }

  const foreignKeyViolations = await db.foreignKeyViolations();
  for (const violation of foreignKeyViolations) {
    issues.push({
      code: 'fk_violation',
      message: `${violation.constraint}: ${violation.missing} ${violation.childTable}.${violation.childColumn} row(s) have no ${violation.parentTable}.${violation.parentColumn}`,
    });
  }

  const hashes: ParityReport['hashes'] = [];
  for (const table of TABLE_ORDER) {
    const rows = plan.tables[table];
    if (rows.length === 0) continue;
    const sampled = sampleRows(rows, 20);
    const byId = new Map(sampled.map((row) => [row.id, row]));
    const dbRows = await db.fetchRows(
      table,
      [...byId.keys()],
      TABLE_SPECS[table].columns,
    );
    const mismatches: string[] = [];
    for (const row of sampled) {
      const dbRow = dbRows.get(row.id);
      if (!dbRow) {
        mismatches.push(`${row.id}: missing`);
        continue;
      }
      const expectedHash = hashRow(
        table,
        row.id,
        row.values,
        TABLE_SPECS[table].columns,
      );
      const actualHash = hashRow(
        table,
        row.id,
        dbRow,
        TABLE_SPECS[table].columns,
      );
      if (expectedHash !== actualHash) {
        mismatches.push(`${row.id}: field hash differs`);
      }
    }
    hashes.push({ table, sampled: sampled.length, mismatches });
    for (const mismatch of mismatches.slice(0, 10)) {
      const [id, reason] = mismatch.split(': ');
      issues.push({
        code: reason === 'missing' ? 'row_missing' : 'row_hash_mismatch',
        message: `${table}/${id}: ${reason}`,
      });
    }
    if (mismatches.length > 10) {
      issues.push({
        code: 'row_hash_mismatch',
        message: `${table}: ${mismatches.length - 10} more sampled rows differ`,
      });
    }
  }

  const images: ParityReport['images'] = [];
  if (options.skipImages) {
    warnings.push('Image checks skipped by --skip-images');
  } else if (!imageProbe) {
    warnings.push(
      'No image probe available (R2 is not configured and the export has no _storage): image check skipped',
    );
  } else if (plan.files.length === 0) {
    warnings.push('Export has no referenced files; image check is vacuously empty');
  } else {
    const sample = sampleRows(
      plan.files,
      options.imageSampleSize ?? 20,
    );
    for (const file of sample) {
      const result = await imageProbe.probe(file);
      images.push({
        key: file.key,
        mode: imageProbe.mode,
        ok: result.ok,
        ...(result.detail ? { detail: result.detail } : {}),
      });
      if (!result.ok) {
        issues.push({
          code: 'image_missing',
          message: `${imageProbe.mode} object ${file.key} is not readable${result.detail ? `: ${result.detail}` : ''}`,
        });
      }
    }
    if (images.length < plan.files.length) {
      warnings.push(
        `Checked ${images.length}/${plan.files.length} images (sample limit)`,
      );
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    warnings,
    counts,
    duplicateSlugs,
    foreignKeyViolations,
    hashes,
    images,
  };
}

// ─── Postgres implementation ─────────────────────────────────────────

const quoteIdent = (name: string): string => `"${name.replace(/"/g, '""')}"`;

const bareTableName = (regclass: string): string => {
  const last = regclass.split('.').pop();
  return last && last.length > 0 ? last : regclass;
};

export function createPgParityDb(pool: Pool): ParityDb {
  return {
    async count(table) {
      const result = await pool.query<{ count: number }>(
        `select count(*)::int as count from ${quoteIdent(table)}`,
      );
      return result.rows[0]?.count ?? 0;
    },

    async duplicateSlugs() {
      const result = await pool.query<{
        family_id: string;
        slug: string;
        count: number;
      }>(
        `select family_id, slug, count(*)::int as count
           from "pages"
          group by family_id, slug
         having count(*) > 1
          order by family_id, slug`,
      );
      return result.rows.map((row) => ({
        familyId: row.family_id,
        slug: row.slug,
        count: row.count,
      }));
    },

    async foreignKeyViolations() {
      const catalog = await pool.query<{
        constraint_name: string;
        child_table: string;
        child_column: string;
        parent_table: string;
        parent_column: string;
      }>(
        `select c.conname as constraint_name,
                c.conrelid::regclass::text as child_table,
                a.attname as child_column,
                c.confrelid::regclass::text as parent_table,
                af.attname as parent_column
           from pg_constraint c
           join pg_attribute a
             on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
           join pg_attribute af
             on af.attrelid = c.confrelid and af.attnum = c.confkey[1]
          where c.contype = 'f'
            and array_length(c.conkey, 1) = 1
          order by c.conname`,
      );

      const violations: ForeignKeyViolation[] = [];
      for (const fk of catalog.rows) {
        const childTable = bareTableName(fk.child_table);
        const parentTable = bareTableName(fk.parent_table);
        const result = await pool.query<{ count: number }>(
          `select count(*)::int as count
             from ${quoteIdent(childTable)} c
            where c.${quoteIdent(fk.child_column)} is not null
              and not exists (
                select 1 from ${quoteIdent(parentTable)} p
                 where p.${quoteIdent(fk.parent_column)} = c.${quoteIdent(fk.child_column)}
              )`,
        );
        const missing = result.rows[0]?.count ?? 0;
        if (missing > 0) {
          violations.push({
            constraint: fk.constraint_name,
            childTable,
            childColumn: fk.child_column,
            parentTable,
            parentColumn: fk.parent_column,
            missing,
          });
        }
      }
      return violations;
    },

    async fetchRows(table, ids, columns) {
      if (ids.length === 0) return new Map();
      const result = await pool.query(
        `select ${columns.map(quoteIdent).join(', ')}
           from ${quoteIdent(table)}
          where "id" = any($1::text[])`,
        [ids],
      );
      const map = new Map<string, Record<string, unknown>>();
      for (const row of result.rows as Array<Record<string, unknown>>) {
        map.set(String(row.id), row);
      }
      return map;
    },
  };
}

// ─── Image probes ────────────────────────────────────────────────────

async function sha256File(path: string): Promise<string> {
  const hash = createHash('sha256');
  await new Promise<void>((resolvePromise, rejectPromise) => {
    const stream = createReadStream(path);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolvePromise());
    stream.on('error', rejectPromise);
  });
  return hash.digest('hex');
}

export function createLocalImageProbe(): ImageProbe {
  return {
    mode: 'local',
    async probe(file) {
      try {
        const info = await stat(file.sourcePath);
        if (!info.isFile()) return { ok: false, detail: 'not a file' };
        if (info.size !== file.size) {
          return {
            ok: false,
            detail: `size ${info.size} != manifest ${file.size}`,
          };
        }
        if (file.sha256) {
          const actual = await sha256File(file.sourcePath);
          if (actual !== file.sha256) {
            return { ok: false, detail: 'sha256 mismatch' };
          }
        }
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          detail: error instanceof Error ? error.message : String(error),
        };
      }
    },
  };
}

export function createR2ImageProbe(config: {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}): ImageProbe {
  const client = new S3Client({
    region: 'auto',
    endpoint: config.endpoint,
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
  return {
    mode: 'r2',
    async probe(file) {
      try {
        const head = await client.send(
          new HeadObjectCommand({ Bucket: config.bucket, Key: file.key }),
        );
        if (head.ContentLength !== undefined && head.ContentLength !== file.size) {
          return {
            ok: false,
            detail: `R2 size ${head.ContentLength} != ${file.size}`,
          };
        }
        return { ok: true };
      } catch (error) {
        const name =
          typeof error === 'object' && error !== null && 'name' in error
            ? String((error as { name: unknown }).name)
            : '';
        return {
          ok: false,
          detail:
            name === 'NotFound' || name === 'NoSuchKey'
              ? 'not found in R2'
              : error instanceof Error
                ? error.message
                : String(error),
        };
      }
    },
  };
}

// ─── CLI ─────────────────────────────────────────────────────────────

interface CliOptions {
  input?: string;
  userMap?: string;
  help: boolean;
  skipImages: boolean;
  allowLocalImages: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    help: false,
    skipImages: false,
    allowLocalImages: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const [flag, inline] = arg.includes('=') ? arg.split(/=(.*)/s, 2) : [arg, undefined];
    const value = (): string => {
      if (inline !== undefined) return inline;
      const next = argv[index + 1];
      if (next === undefined) throw new Error(`Missing value for ${flag}`);
      index += 1;
      return next;
    };
    switch (flag) {
      case '--in':
        options.input = value();
        break;
      case '--user-map':
        options.userMap = value();
        break;
      case '--skip-images':
        options.skipImages = true;
        break;
      case '--allow-local-images':
        options.allowLocalImages = true;
        break;
      case '--help':
      case '-h':
        options.help = true;
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

const HELP = `Usage: DATABASE_URL=... npx tsx api/scripts/verify-parity.ts --in <export-dir> --user-map <clerk-map.json> [--skip-images] [--allow-local-images]

Checks row counts, foreign keys, duplicate (family_id, slug), sampled field
hashes, and up to 20 R2 image HEADs. R2 is required; --allow-local-images
checks the export's _storage files instead and is only for dry runs. Exit code
1 on any issue.`;

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(HELP);
    return;
  }
  if (!options.input || !options.userMap) {
    throw new Error(`--in and --user-map are required\n\n${HELP}`);
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to verify the cutover');
  }

  const exp = await loadExport(options.input);
  const userMap = await readUserMapFile(options.userMap);
  const plan = buildPlan(exp, userMap);

  const r2 = r2ConfigFromEnv();
  if (!r2 && !options.skipImages && !options.allowLocalImages) {
    throw new Error(
      'R2_* environment variables are required for the cutover image check. ' +
        'Use --allow-local-images only for a dry run.',
    );
  }
  const imageProbe = options.skipImages
    ? null
    : r2
      ? createR2ImageProbe(r2)
      : createLocalImageProbe();

  const pool = new Pool({ connectionString: databaseUrl, max: 2 });
  try {
    const db = createPgParityDb(pool);
    const report = await verifyParity(plan, db, imageProbe, {
      skipImages: options.skipImages,
    });
    console.log(JSON.stringify(report, null, 2));
    if (!report.ok) {
      console.error(
        `Parity check failed with ${report.issues.length} issue(s)`,
      );
      process.exitCode = 1;
    }
  } finally {
    await pool.end();
  }
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(
      JSON.stringify({ level: 'error', msg: 'parity_check_failed', message }),
    );
    process.exitCode = 1;
  });
}
