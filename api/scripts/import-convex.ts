/**
 * Convex export → Postgres SQL + R2 file manifest.
 *
 * This script never writes to Convex and never applies SQL. It reads an
 * *unzipped* `npx convex export --include-file-storage` snapshot and emits
 * per-table, idempotent SQL files (parents first) plus a manifest that the
 * cutover runbook applies with `psql`.
 *
 * Real Convex export layout (docs.convex.dev/database/backup-restore):
 *
 *   <export>/<table>/documents.jsonl
 *   <export>/_storage/documents.jsonl   # { _id, contentType, size, sha256, _creationTime }
 *   <export>/_storage/<storageId>       # raw file bytes
 *
 * The CLI writes a ZIP (even with `--path dir/`), so unzip it first. A flat
 * root `documents.jsonl` with a `_table` field is also accepted for older
 * exports.
 *
 * Usage:
 *   npx tsx api/scripts/import-convex.ts \
 *     --in backups/2026-11-06/export \
 *     --user-map backups/2026-11-06/user-map.json \
 *     --out backups/2026-11-06/sql [--dry-run]
 *
 * R2: when R2_ENDPOINT/R2_BUCKET/R2_ACCESS_KEY_ID/R2_SECRET_ACCESS_KEY are
 * set (and --dry-run is not), each referenced file is uploaded and HEAD-checked
 * before `files.sql` is written. Otherwise `files.pending.sql` and
 * `r2-manifest.json` are emitted; apply that SQL only after the upload.
 */

import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

// ─── Table specs ─────────────────────────────────────────────────────

export const TABLE_ORDER = [
  'users',
  'families',
  'family_members',
  'files',
  'pages',
  'links',
  'routines',
  'routine_completions',
  'tasks',
  'recipes',
  'recipe_ingredients',
  'recipe_steps',
  'recipe_import_jobs',
  'grocery_items',
  'user_profiles',
  'content_translations',
  'api_keys',
] as const;

export type TableName = (typeof TABLE_ORDER)[number];

export interface TableSpec {
  readonly columns: readonly string[];
  readonly booleanColumns: readonly string[];
}

export const TABLE_SPECS: Record<TableName, TableSpec> = {
  users: {
    columns: ['id', 'email', 'name', 'legacy_id', 'created_at'],
    booleanColumns: [],
  },
  families: {
    columns: ['id', 'name', 'owner_user_id', 'invite_token', 'created_at'],
    booleanColumns: [],
  },
  family_members: {
    columns: [
      'id',
      'family_id',
      'user_id',
      'role',
      'display_name',
      'joined_at',
      'invited_by',
    ],
    booleanColumns: [],
  },
  files: {
    columns: [
      'id',
      'key',
      'family_id',
      'uploaded_by',
      'content_type',
      'size',
      'status',
      'created_at',
    ],
    booleanColumns: [],
  },
  pages: {
    columns: [
      'id',
      'family_id',
      'title',
      'title_locale',
      'slug',
      'type',
      'content',
      'content_locale',
      'location',
      'location_locale',
      'photo_id',
      'thumbnail_photo_id',
      'pinned_to_today',
      'created_by',
      'updated_by',
      'updated_at',
    ],
    booleanColumns: ['pinned_to_today'],
  },
  links: {
    columns: [
      'id',
      'family_id',
      'source_page_id',
      'target_title',
      'target_page_id',
    ],
    booleanColumns: [],
  },
  routines: {
    columns: [
      'id',
      'family_id',
      'title',
      'title_locale',
      'description',
      'description_locale',
      'frequency',
      'day_of_week',
      'days_of_week',
      'day_of_month',
      'page_id',
      'sort_order',
      'is_active',
      'created_by',
    ],
    booleanColumns: ['is_active'],
  },
  routine_completions: {
    columns: ['id', 'family_id', 'routine_id', 'date', 'completed_by'],
    booleanColumns: [],
  },
  tasks: {
    columns: [
      'id',
      'family_id',
      'title',
      'title_locale',
      'note',
      'note_locale',
      'status',
      'due_date',
      'created_by',
      'completed_at',
      'created_at',
    ],
    booleanColumns: [],
  },
  recipes: {
    columns: [
      'id',
      'family_id',
      'title',
      'title_locale',
      'status',
      'source_url',
      'normalized_source_url',
      'source_type',
      'source_domain',
      'source_name',
      'source_image_url',
      'source_image_storage_id',
      'source_language',
      'notes',
      'notes_locale',
      'search_text',
      'ingredient_count',
      'step_count',
      'created_by',
      'updated_by',
      'created_at',
      'updated_at',
      'reviewed_at',
      'manually_edited_at',
    ],
    booleanColumns: [],
  },
  recipe_ingredients: {
    columns: [
      'id',
      'family_id',
      'recipe_id',
      'section',
      'text',
      'source_locale',
      'sort_order',
    ],
    booleanColumns: [],
  },
  recipe_steps: {
    columns: [
      'id',
      'family_id',
      'recipe_id',
      'section',
      'text',
      'source_locale',
      'sort_order',
    ],
    booleanColumns: [],
  },
  recipe_import_jobs: {
    columns: [
      'id',
      'family_id',
      'recipe_id',
      'source_url',
      'normalized_source_url',
      'source_type',
      'source_domain',
      'target_locale',
      'pipeline_version',
      'created_by',
      'status',
      'stage',
      'attempt_count',
      'lease_token',
      'lease_expires_at',
      'last_error_code',
      'last_error_message',
      'created_at',
      'updated_at',
    ],
    booleanColumns: [],
  },
  grocery_items: {
    columns: [
      'id',
      'family_id',
      'name',
      'name_locale',
      'count',
      'quantity',
      'status',
      'added_by',
      'bought_at',
      'bought_by',
      'created_at',
    ],
    booleanColumns: [],
  },
  user_profiles: {
    columns: [
      'id',
      'user_id',
      'display_name',
      'locale',
      'timezone',
      'current_family_id',
      'auto_translate_enabled',
      'username',
    ],
    booleanColumns: ['auto_translate_enabled'],
  },
  content_translations: {
    columns: [
      'id',
      'family_id',
      'entity_type',
      'entity_id',
      'field',
      'target_locale',
      'source_hash',
      'generation',
      'status',
      'detected_source_locale',
      'normalized_source',
      'translated_text',
      'provider',
      'model',
      'error_code',
      'retry_after',
      'lease_expires_at',
      'updated_at',
    ],
    booleanColumns: [],
  },
  api_keys: {
    columns: [
      'id',
      'key_hash',
      'key_prefix',
      'family_id',
      'label',
      'created_by',
      'created_at',
      'revoked_at',
    ],
    booleanColumns: [],
  },
};

/** Convex export table directories that this migration knows about. */
export const CONVEX_TABLES = new Set([
  'users',
  'families',
  'familyMembers',
  'pages',
  'links',
  'routines',
  'routineCompletions',
  'tasks',
  'recipes',
  'recipeIngredients',
  'recipeSteps',
  'recipeImportJobs',
  'groceryItems',
  'userProfiles',
  'contentTranslations',
  'apiKeys',
  'secrets',
  'authAccounts',
  'authSessions',
  'authRefreshTokens',
  'authVerificationCodes',
  'authVerifiers',
  'authRateLimits',
]);

/** Exported Convex tables that intentionally do not become Postgres rows. */
export const SKIPPED_CONVEX_TABLES = new Set([
  'authAccounts',
  'authSessions',
  'authRefreshTokens',
  'authVerificationCodes',
  'authVerifiers',
  'authRateLimits',
  'secrets',
]);

const STORAGE_TABLE = '_storage';

// ─── Types ───────────────────────────────────────────────────────────

export type SqlValue = string | number | boolean | number[] | null;
export type RawDoc = Record<string, unknown> & { _id: string };

export interface StorageObject {
  id: string;
  sourcePath: string;
  contentType: string;
  size: number;
  sha256: string | null;
  createdAt: number;
}

export interface ConvexExport {
  dir: string;
  tables: Record<string, RawDoc[]>;
  storage: Map<string, StorageObject>;
  checksums: Record<string, string>;
  skippedTables: string[];
  unknownTables: string[];
}

export interface PlannedRow {
  id: string;
  values: Record<string, SqlValue>;
}

export interface PlannedFile {
  id: string;
  key: string;
  familyId: string;
  uploadedBy: string | null;
  contentType: string;
  size: number;
  createdAt: number;
  sourcePath: string;
  sha256: string | null;
  row: PlannedRow;
}

export interface MigrationPlan {
  tables: Record<TableName, PlannedRow[]>;
  counts: Record<TableName, number>;
  sourceCounts: Record<string, number>;
  files: PlannedFile[];
  skippedStorageIds: string[];
  unmappedUsers: string[];
  secretNames: string[];
  userMap: Record<string, string>;
  checksums: Record<string, string>;
  skippedTables: string[];
  unknownTables: string[];
  /** Translation cache rows whose source entity no longer exists (safe to drop). */
  orphanTranslations: string[];
}

export interface FileUploader {
  upload(file: PlannedFile): Promise<void>;
}

export interface MigrationResult {
  outDir: string;
  counts: Record<TableName, number>;
  files: PlannedFile[];
  pendingFilesSql: string | null;
  manifestPath: string;
}

export class MigrationError extends Error {
  readonly issues: string[];

  constructor(message: string, issues: string[] = []) {
    super(issues.length > 0 ? `${message}\n- ${issues.join('\n- ')}` : message);
    this.name = 'MigrationError';
    this.issues = issues;
  }
}

// ─── Small normalizers ───────────────────────────────────────────────

const asString = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value);
};

const requiredString = (value: unknown, where: string): string => {
  const text = asString(value);
  if (text === null || text.length === 0) {
    throw new MigrationError(`Missing required string field ${where}`);
  }
  return text;
};

const asNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : null;
};

const requiredNumber = (value: unknown, where: string): number => {
  const number = asNumber(value);
  if (number === null) {
    throw new MigrationError(`Missing required number field ${where}`);
  }
  return number;
};

/** Convex may store booleans as `true`/`false` or legacy 0/1. */
const asBoolean = (value: unknown): boolean | null => {
  if (value === null || value === undefined || value === '') return null;
  if (value === true || value === 1 || value === '1' || value === 'true') {
    return true;
  }
  if (value === false || value === 0 || value === '0' || value === 'false') {
    return false;
  }
  return Boolean(value);
};

const asBooleanOr = (value: unknown, fallback: boolean): boolean =>
  asBoolean(value) ?? fallback;

// ─── Reading the export ──────────────────────────────────────────────

async function readJsonl(path: string): Promise<RawDoc[]> {
  const text = await readFile(path, 'utf8');
  const docs: RawDoc[] = [];
  const lines = text.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (line.length === 0) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      throw new MigrationError(
        `Invalid JSON in ${path} at line ${index + 1}`,
      );
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new MigrationError(
        `Expected a JSON object in ${path} at line ${index + 1}`,
      );
    }
    const doc = parsed as Record<string, unknown>;
    if (typeof doc._id !== 'string' || doc._id.length === 0) {
      throw new MigrationError(
        `Document in ${path} at line ${index + 1} has no string _id`,
      );
    }
    docs.push(doc as RawDoc);
  }
  return docs;
}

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

function sniffContentType(path: string, bytes: Buffer): string {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  )) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (bytes.length >= 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
    bytes.subarray(8, 12).toString('ascii') === 'WEBP') {
    return 'image/webp';
  }
  if (bytes.length >= 6 && bytes.subarray(0, 4).toString('ascii') === 'GIF8') {
    return 'image/gif';
  }
  if (path.endsWith('.png')) return 'image/png';
  if (path.endsWith('.jpg') || path.endsWith('.jpeg')) return 'image/jpeg';
  if (path.endsWith('.webp')) return 'image/webp';
  if (path.endsWith('.gif')) return 'image/gif';
  return 'application/octet-stream';
}

/** Reads the documented per-table export layout (and the older flat JSONL). */
export async function loadExport(dir: string): Promise<ConvexExport> {
  const absolute = resolve(dir);
  let isDirectory = false;
  try {
    isDirectory = (await stat(absolute)).isDirectory();
  } catch {
    throw new MigrationError(`Export path does not exist: ${absolute}`);
  }
  if (!isDirectory) {
    throw new MigrationError(
      `Export path must be an unzipped directory, got file ${absolute}. ` +
        'The Convex CLI downloads a ZIP even with --path dir/; run `unzip` first.',
    );
  }

  const entries = await readdir(absolute, { withFileTypes: true });
  const zipFiles = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.zip'))
    .map((entry) => entry.name);
  if (zipFiles.length > 0 && !entries.some((entry) => entry.isDirectory() && entry.name !== '_storage')) {
    throw new MigrationError(
      `Export directory contains only ZIP file(s) (${zipFiles.join(', ')}). ` +
        'Unzip the snapshot before importing.',
    );
  }

  const tables: Record<string, RawDoc[]> = {};
  const checksums: Record<string, string> = {};

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === STORAGE_TABLE || entry.name.startsWith('_')) continue;
    const tablePath = join(absolute, entry.name, 'documents.jsonl');
    try {
      await stat(tablePath);
    } catch {
      continue;
    }
    tables[entry.name] = await readJsonl(tablePath);
    checksums[`${entry.name}/documents.jsonl`] = await sha256File(tablePath);
  }

  // Older exports used one root documents.jsonl with a `_table` field.
  const rootJsonl = join(absolute, 'documents.jsonl');
  try {
    await stat(rootJsonl);
    const docs = await readJsonl(rootJsonl);
    checksums['documents.jsonl'] = await sha256File(rootJsonl);
    for (const doc of docs) {
      const table = asString(doc._table);
      if (!table) {
        throw new MigrationError(
          'Root documents.jsonl is missing the `_table` field; expected a per-table export directory',
        );
      }
      const { _table: _ignored, ...rest } = doc;
      (tables[table] ??= []).push(rest as RawDoc);
    }
  } catch (error) {
    if (!(error instanceof MigrationError) && (error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error;
    }
    if (error instanceof MigrationError) throw error;
  }

  const skippedTables: string[] = [];
  const unknownTables: string[] = [];
  for (const table of Object.keys(tables)) {
    if (SKIPPED_CONVEX_TABLES.has(table)) skippedTables.push(table);
    else if (!CONVEX_TABLES.has(table)) {
      unknownTables.push(table);
    }
  }

  const storage = new Map<string, StorageObject>();
  const storageDir = join(absolute, STORAGE_TABLE);
  const storageMetaPath = join(storageDir, 'documents.jsonl');
  try {
    await stat(storageMetaPath);
    checksums[`${STORAGE_TABLE}/documents.jsonl`] = await sha256File(storageMetaPath);
    const docs = await readJsonl(storageMetaPath);
    for (const doc of docs) {
      const storageEntries = await readdir(storageDir).catch(() => [] as string[]);
      const fileName =
        storageEntries.find((name) => name === doc._id) ??
        storageEntries.find((name) => name.startsWith(`${doc._id}.`));
      const sourcePath = join(storageDir, fileName ?? doc._id);
      let fileSize = 0;
      let bytes: Buffer;
      try {
        const info = await stat(sourcePath);
        if (!info.isFile()) throw new Error('not a file');
        fileSize = info.size;
        bytes = await readFile(sourcePath);
      } catch {
        throw new MigrationError(
          `_storage metadata references ${doc._id} but no matching file exists in _storage/. ` +
            'Re-export with --include-file-storage.',
        );
      }
      const metadataSize = asNumber(doc.size);
      if (metadataSize !== null && metadataSize !== fileSize) {
        throw new MigrationError(
          `_storage/${doc._id} is ${fileSize} bytes but metadata says ${metadataSize}`,
        );
      }
      const metadataSha = asString(doc.sha256);
      if (metadataSha) {
        const digest = createHash('sha256').update(bytes);
        const actualShaHex = digest.copy().digest('hex');
        const actualShaBase64 = digest.digest('base64');
        if (metadataSha !== actualShaHex && metadataSha !== actualShaBase64) {
          throw new MigrationError(
            `_storage/${doc._id} checksum does not match metadata`,
          );
        }
      }
      storage.set(doc._id, {
        id: doc._id,
        sourcePath,
        contentType:
          asString(doc.contentType) ??
          asString(doc.mimeType) ??
          asString(doc.content_type) ??
          sniffContentType(sourcePath, bytes),
        size: fileSize,
        sha256: metadataSha ?? createHash('sha256').update(bytes).digest('hex'),
        createdAt: asNumber(doc._creationTime) ?? 0,
      });
    }
  } catch (error) {
    if (error instanceof MigrationError) throw error;
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    const hasFiles = entries.some(
      (entry) => entry.isDirectory() && entry.name === STORAGE_TABLE,
    );
    if (hasFiles) {
      const leftover = await readdir(storageDir).catch(() => [] as string[]);
      if (leftover.length > 0) {
        throw new MigrationError(
          `_storage exists but ${STORAGE_TABLE}/documents.jsonl is missing`,
        );
      }
    }
  }

  return {
    dir: absolute,
    tables,
    storage,
    checksums,
    skippedTables,
    unknownTables,
  };
}

// ─── User map ────────────────────────────────────────────────────────

export function normalizeUserMap(input: unknown): Record<string, string> {
  const map: Record<string, string> = {};
  const add = (from: unknown, to: unknown, where: string): void => {
    const convexId = asString(from)?.trim();
    const clerkId = asString(to)?.trim();
    if (!convexId || !clerkId) {
      throw new MigrationError(
        `Invalid user map entry ${where}: both Convex user ID and Clerk user ID are required`,
      );
    }
    if (map[convexId] !== undefined) {
      throw new MigrationError(`Duplicate user map entry for ${convexId}`);
    }
    map[convexId] = clerkId;
  };

  if (Array.isArray(input)) {
    input.forEach((entry, index) => {
      if (typeof entry !== 'object' || entry === null) {
        throw new MigrationError(`Invalid user map entry at index ${index}`);
      }
      const record = entry as Record<string, unknown>;
      add(
        record.convexUserId ?? record.convexId ?? record.from,
        record.clerkUserId ?? record.clerkId ?? record.to,
        `at index ${index}`,
      );
    });
  } else if (typeof input === 'object' && input !== null) {
    const record = input as Record<string, unknown>;
    if (Array.isArray(record.users)) {
      return normalizeUserMap(record.users);
    }
    for (const [from, to] of Object.entries(record)) {
      add(from, to, from);
    }
  } else {
    throw new MigrationError('User map must be a JSON object or array');
  }

  const seenClerk = new Map<string, string>();
  for (const [convexId, clerkId] of Object.entries(map)) {
    const previous = seenClerk.get(clerkId);
    if (previous !== undefined && previous !== convexId) {
      throw new MigrationError(
        `Clerk user ID ${clerkId} is mapped from both ${previous} and ${convexId}`,
      );
    }
    seenClerk.set(clerkId, convexId);
  }
  return map;
}

export async function readUserMapFile(path: string): Promise<Record<string, string>> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    throw new MigrationError(
      `Could not read user map ${path}: ${(error as Error).message}`,
    );
  }
  return normalizeUserMap(parsed);
}

// ─── Planning ────────────────────────────────────────────────────────

interface BuildPlanOptions {
  /** Refuse to edit blocks that would silently drop rows. */
  allowUnmappedUsers?: boolean;
}

function byId(docs: RawDoc[]): Map<string, RawDoc> {
  const map = new Map<string, RawDoc>();
  for (const doc of docs) {
    if (map.has(doc._id)) {
      throw new MigrationError(`Duplicate Convex _id ${doc._id}`);
    }
    map.set(doc._id, doc);
  }
  return map;
}

function requireFk(
  issues: string[],
  known: Map<string, unknown>,
  id: unknown,
  where: string,
): void {
  if (id === null || id === undefined) return;
  const text = asString(id);
  if (text === null || !known.has(text)) {
    issues.push(`${where}: missing foreign key ${String(id)}`);
  }
}

/** Content-translation entityType -> Convex export table name. */
const ENTITY_TABLE: Record<string, string> = {
  task: 'tasks',
  routine: 'routines',
  page: 'pages',
  groceryItem: 'groceryItems',
  recipe: 'recipes',
  recipeIngredient: 'recipeIngredients',
  recipeStep: 'recipeSteps',
};

function collectReferencedUsers(exp: ConvexExport): string[] {
  const referenced = new Set<string>();
  const add = (value: unknown): void => {
    const text = asString(value);
    if (text) referenced.add(text);
  };
  const tables = exp.tables;
  for (const family of tables.families ?? []) add(family.ownerUserId);
  for (const member of tables.familyMembers ?? []) {
    add(member.userId);
    add(member.invitedBy);
  }
  for (const page of tables.pages ?? []) {
    add(page.createdBy);
    add(page.updatedBy);
  }
  for (const routine of tables.routines ?? []) add(routine.createdBy);
  for (const completion of tables.routineCompletions ?? []) {
    add(completion.completedBy);
  }
  for (const task of tables.tasks ?? []) add(task.createdBy);
  for (const recipe of tables.recipes ?? []) {
    add(recipe.createdBy);
    add(recipe.updatedBy);
  }
  for (const job of tables.recipeImportJobs ?? []) add(job.createdBy);
  for (const item of tables.groceryItems ?? []) {
    add(item.addedBy);
    add(item.boughtBy);
  }
  for (const key of tables.apiKeys ?? []) add(key.createdBy);
  for (const profile of tables.userProfiles ?? []) add(profile.userId);
  return [...referenced].sort();
}

function fileRowsFromStorage(
  exp: ConvexExport,
): { files: PlannedFile[]; skippedStorageIds: string[] } {
  const refs = new Map<string, Map<string, string>>(); // storageId -> familyId -> why
  const addRef = (storageId: unknown, familyId: unknown, why: string): void => {
    const id = asString(storageId);
    const family = asString(familyId);
    if (!id) return;
    if (!family) {
      throw new MigrationError(`${why} references ${id} without a familyId`);
    }
    const families = refs.get(id) ?? new Map<string, string>();
    families.set(family, why);
    refs.set(id, families);
  };

  for (const page of exp.tables.pages ?? []) {
    addRef(page.photoId, page.familyId, `pages/${page._id}.photoId`);
    addRef(
      page.thumbnailPhotoId,
      page.familyId,
      `pages/${page._id}.thumbnailPhotoId`,
    );
  }
  for (const recipe of exp.tables.recipes ?? []) {
    addRef(
      recipe.sourceImageStorageId,
      recipe.familyId,
      `recipes/${recipe._id}.sourceImageStorageId`,
    );
  }

  const issues: string[] = [];
  const files: PlannedFile[] = [];
  for (const [storageId, families] of refs) {
    const object = exp.storage.get(storageId);
    if (!object) {
      const why = [...families.values()].join(', ');
      issues.push(
        `${why} references storage ${storageId} but it is not in _storage (re-export with --include-file-storage)`,
      );
      continue;
    }
    if (families.size > 1) {
      issues.push(
        `storage ${storageId} is referenced by multiple families: ${[...families.keys()].join(', ')}`,
      );
      continue;
    }
    const [familyId] = families.keys();
    files.push({
      id: storageId,
      key: storageId,
      familyId,
      uploadedBy: null,
      contentType: object.contentType,
      size: object.size,
      createdAt: object.createdAt,
      sourcePath: object.sourcePath,
      sha256: object.sha256,
      row: {
        id: storageId,
        values: {
          id: storageId,
          key: storageId,
          family_id: familyId,
          uploaded_by: null,
          content_type: object.contentType,
          size: object.size,
          status: 'ready',
          created_at: object.createdAt,
        },
      },
    });
  }
  if (issues.length > 0) {
    throw new MigrationError('File ownership could not be derived', issues);
  }
  files.sort((a, b) => a.id.localeCompare(b.id));

  const skippedStorageIds = [...exp.storage.keys()]
    .filter((id) => !refs.has(id))
    .sort();
  return { files, skippedStorageIds };
}

function checkDuplicateKeys(plan: MigrationPlan): void {
  const issues: string[] = [];
  const check = (
    table: TableName,
    columns: string[],
    label: string,
  ): void => {
    const seen = new Map<string, string>();
    for (const row of plan.tables[table]) {
      // Nullable unique columns do not collide with each other in Postgres.
      if (columns.some((column) => row.values[column] === null)) continue;
      const key = columns.map((column) => String(row.values[column])).join('\u0000');
      const previous = seen.get(key);
      if (previous !== undefined) {
        issues.push(
          `${table}: duplicate ${label} ${JSON.stringify(
            columns.map((column) => row.values[column]),
          )} for ${previous} and ${row.id}`,
        );
      } else {
        seen.set(key, row.id);
      }
    }
  };

  check('users', ['email'], 'email');
  check('families', ['invite_token'], 'invite_token');
  check('family_members', ['family_id', 'user_id'], '(family_id,user_id)');
  check('pages', ['family_id', 'slug'], '(family_id,slug)');
  check('routine_completions', ['routine_id', 'date'], '(routine_id,date)');
  check('files', ['key'], 'key');
  check('user_profiles', ['user_id'], 'user_id');
  check('user_profiles', ['username'], 'username');
  check(
    'content_translations',
    ['family_id', 'entity_type', 'entity_id', 'field', 'target_locale'],
    'translation identity',
  );
  check('api_keys', ['key_hash'], 'key_hash');

  if (issues.length > 0) {
    throw new MigrationError('Export contains duplicate unique keys', issues);
  }
}

export function buildPlan(
  exp: ConvexExport,
  rawUserMap: unknown,
  _options: BuildPlanOptions = {},
): MigrationPlan {
  if (rawUserMap === null || rawUserMap === undefined) {
    throw new MigrationError(
      'A Clerk user map is required: pass --user-map clerk-map.json (Convex user ID → Clerk user ID)',
    );
  }
  const userMap = normalizeUserMap(rawUserMap);
  if (Object.keys(userMap).length === 0) {
    throw new MigrationError('The Clerk user map is empty');
  }
  const unknownTables = exp.unknownTables.filter(
    (table) => !table.startsWith('_'),
  );
  if (unknownTables.length > 0) {
    throw new MigrationError(
      'Export contains table(s) this migration does not know; refusing to drop data silently',
      unknownTables,
    );
  }

  const tables = exp.tables;
  const orphanTranslations: string[] = [];
  tables.contentTranslations = (tables.contentTranslations ?? []).filter((translation) => {
    const entityType = asString(translation.entityType);
    const table = entityType ? ENTITY_TABLE[entityType] : undefined;
    const entityId = asString(translation.entityId);
    if (!table || !entityId || !byId(tables[table] ?? []).has(entityId)) {
      orphanTranslations.push(String(translation._id));
      return false;
    }
    return true;
  });
  const userDocs = byId(tables.users ?? []);
  const familyDocs = byId(tables.families ?? []);
  const pageDocs = byId(tables.pages ?? []);
  const routineDocs = byId(tables.routines ?? []);
  const recipeDocs = byId(tables.recipes ?? []);

  for (const [convexId, clerkId] of Object.entries(userMap)) {
    if (!userDocs.has(convexId)) {
      throw new MigrationError(
        `User map references ${convexId}, which is not a users document in the export`,
      );
    }
    if (!clerkId.startsWith('user_')) {
      throw new MigrationError(
        `User map value for ${convexId} is not a Clerk user ID (expected user_…): ${clerkId}`,
      );
    }
  }

  const referencedUsers = collectReferencedUsers(exp);
  const unmappedReferenced = referencedUsers.filter(
    (id) => userMap[id] === undefined,
  );
  if (unmappedReferenced.length > 0) {
    throw new MigrationError(
      'User-owned rows reference Convex users with no Clerk mapping; refusing to create orphans',
      unmappedReferenced.map(
        (id) => `${id} is referenced by content but missing from the user map`,
      ),
    );
  }
  const unmappedUsers = [...userDocs.keys()]
    .filter((id) => userMap[id] === undefined)
    .sort();

  const issues: string[] = [];
  for (const family of familyDocs.values()) {
    requireFk(issues, userDocs, family.ownerUserId, `families/${family._id}.ownerUserId`);
  }
  for (const member of tables.familyMembers ?? []) {
    requireFk(issues, familyDocs, member.familyId, `familyMembers/${member._id}.familyId`);
    requireFk(issues, userDocs, member.userId, `familyMembers/${member._id}.userId`);
    requireFk(issues, userDocs, member.invitedBy, `familyMembers/${member._id}.invitedBy`);
  }
  for (const page of pageDocs.values()) {
    requireFk(issues, familyDocs, page.familyId, `pages/${page._id}.familyId`);
    requireFk(issues, userDocs, page.createdBy, `pages/${page._id}.createdBy`);
    requireFk(issues, userDocs, page.updatedBy, `pages/${page._id}.updatedBy`);
  }
  for (const link of tables.links ?? []) {
    requireFk(issues, familyDocs, link.familyId, `links/${link._id}.familyId`);
    requireFk(issues, pageDocs, link.sourcePageId, `links/${link._id}.sourcePageId`);
    requireFk(issues, pageDocs, link.targetPageId, `links/${link._id}.targetPageId`);
  }
  for (const routine of routineDocs.values()) {
    requireFk(issues, familyDocs, routine.familyId, `routines/${routine._id}.familyId`);
    requireFk(issues, pageDocs, routine.pageId, `routines/${routine._id}.pageId`);
    requireFk(issues, userDocs, routine.createdBy, `routines/${routine._id}.createdBy`);
  }
  for (const completion of tables.routineCompletions ?? []) {
    requireFk(issues, familyDocs, completion.familyId, `routineCompletions/${completion._id}.familyId`);
    requireFk(issues, routineDocs, completion.routineId, `routineCompletions/${completion._id}.routineId`);
    requireFk(issues, userDocs, completion.completedBy, `routineCompletions/${completion._id}.completedBy`);
  }
  for (const task of tables.tasks ?? []) {
    requireFk(issues, familyDocs, task.familyId, `tasks/${task._id}.familyId`);
    requireFk(issues, userDocs, task.createdBy, `tasks/${task._id}.createdBy`);
  }
  for (const recipe of recipeDocs.values()) {
    requireFk(issues, familyDocs, recipe.familyId, `recipes/${recipe._id}.familyId`);
    requireFk(issues, userDocs, recipe.createdBy, `recipes/${recipe._id}.createdBy`);
    requireFk(issues, userDocs, recipe.updatedBy, `recipes/${recipe._id}.updatedBy`);
  }
  for (const table of ['recipeIngredients', 'recipeSteps'] as const) {
    for (const child of tables[table] ?? []) {
      requireFk(issues, familyDocs, child.familyId, `${table}/${child._id}.familyId`);
      requireFk(issues, recipeDocs, child.recipeId, `${table}/${child._id}.recipeId`);
    }
  }
  for (const job of tables.recipeImportJobs ?? []) {
    requireFk(issues, familyDocs, job.familyId, `recipeImportJobs/${job._id}.familyId`);
    requireFk(issues, recipeDocs, job.recipeId, `recipeImportJobs/${job._id}.recipeId`);
    requireFk(issues, userDocs, job.createdBy, `recipeImportJobs/${job._id}.createdBy`);
  }
  for (const item of tables.groceryItems ?? []) {
    requireFk(issues, familyDocs, item.familyId, `groceryItems/${item._id}.familyId`);
    requireFk(issues, userDocs, item.addedBy, `groceryItems/${item._id}.addedBy`);
    requireFk(issues, userDocs, item.boughtBy, `groceryItems/${item._id}.boughtBy`);
  }
  for (const profile of tables.userProfiles ?? []) {
    requireFk(issues, userDocs, profile.userId, `userProfiles/${profile._id}.userId`);
    requireFk(issues, familyDocs, profile.currentFamilyId, `userProfiles/${profile._id}.currentFamilyId`);
  }
  for (const translation of tables.contentTranslations ?? []) {
    requireFk(issues, familyDocs, translation.familyId, `contentTranslations/${translation._id}.familyId`);
    const entityType = asString(translation.entityType);
    const table = entityType ? ENTITY_TABLE[entityType] : undefined;
    if (!table) {
      issues.push(
        `contentTranslations/${translation._id}: unknown entityType ${String(translation.entityType)}`,
      );
    } else {
      const entityDocs = byId(tables[table] ?? []);
      requireFk(
        issues,
        entityDocs,
        translation.entityId,
        `contentTranslations/${translation._id}.entityId`,
      );
    }
  }
  for (const key of tables.apiKeys ?? []) {
    requireFk(issues, familyDocs, key.familyId, `apiKeys/${key._id}.familyId`);
    requireFk(issues, userDocs, key.createdBy, `apiKeys/${key._id}.createdBy`);
  }
  if (issues.length > 0) {
    throw new MigrationError('Export has broken foreign keys', issues);
  }

  const { files, skippedStorageIds } = fileRowsFromStorage(exp);
  const mapUser = (id: unknown, where: string): string | null => {
    const convexId = asString(id);
    if (!convexId) return null;
    const clerkId = userMap[convexId];
    if (!clerkId) {
      throw new MigrationError(`Missing Clerk mapping for ${convexId} (${where})`);
    }
    return clerkId;
  };

  const users: PlannedRow[] = [...userDocs.values()]
    .filter((user) => userMap[user._id] !== undefined)
    .map((user) => {
      const profile = (tables.userProfiles ?? []).find(
        (candidate) => candidate.userId === user._id,
      );
      const email =
        asString(user.email)?.endsWith('@username.invalid') === true
          ? null
          : asString(user.email);
      const name =
        asString(profile?.displayName) ??
        asString(user.name) ??
        email?.split('@')[0] ??
        asString(profile?.username) ??
        'Member';
      return {
        id: userMap[user._id],
        values: {
          id: userMap[user._id],
          email,
          name,
          legacy_id: user._id,
          created_at: requiredNumber(user._creationTime, `users/${user._id}._creationTime`),
        },
      };
    })
    .sort((a, b) => a.id.localeCompare(b.id));

  const rows = (table: TableName): PlannedRow[] => {
    switch (table) {
      case 'users':
        return users;

      case 'families':
        return (tables.families ?? []).map((family) => ({
          id: family._id,
          values: {
            id: family._id,
            name: asString(family.name) ?? 'Family',
            owner_user_id: mapUser(family.ownerUserId, `families/${family._id}`),
            invite_token: requiredString(family.inviteToken, `families/${family._id}.inviteToken`),
            created_at: requiredNumber(family._creationTime, `families/${family._id}._creationTime`),
          },
        }));

      case 'family_members':
        return (tables.familyMembers ?? []).map((member) => ({
          id: member._id,
          values: {
            id: member._id,
            family_id: requiredString(member.familyId, `familyMembers/${member._id}.familyId`),
            user_id: mapUser(member.userId, `familyMembers/${member._id}`),
            role: requiredString(member.role, `familyMembers/${member._id}.role`),
            display_name: asString(member.displayName) ?? 'Member',
            joined_at: requiredNumber(member.joinedAt ?? member._creationTime, `familyMembers/${member._id}.joinedAt`),
            invited_by: mapUser(member.invitedBy, `familyMembers/${member._id}.invitedBy`),
          },
        }));

      case 'files':
        return files.map((file) => file.row);

      case 'pages':
        return (tables.pages ?? []).map((page) => ({
          id: page._id,
          values: {
            id: page._id,
            family_id: requiredString(page.familyId, `pages/${page._id}.familyId`),
            title: asString(page.title) ?? '',
            title_locale: asString(page.titleLocale),
            slug: requiredString(page.slug, `pages/${page._id}.slug`),
            type: requiredString(page.type, `pages/${page._id}.type`),
            content: asString(page.content) ?? '',
            content_locale: asString(page.contentLocale),
            location: asString(page.location),
            location_locale: asString(page.locationLocale),
            photo_id: asString(page.photoId),
            thumbnail_photo_id: asString(page.thumbnailPhotoId),
            pinned_to_today: asBoolean(page.pinnedToToday),
            created_by: mapUser(page.createdBy, `pages/${page._id}.createdBy`),
            created_at: asNumber(page._creationTime),
            updated_by: mapUser(page.updatedBy, `pages/${page._id}.updatedBy`),
            updated_at: requiredNumber(page.updatedAt ?? page._creationTime, `pages/${page._id}.updatedAt`),
          },
        }));

      case 'links':
        return (tables.links ?? []).map((link) => ({
          id: link._id,
          values: {
            id: link._id,
            family_id: requiredString(link.familyId, `links/${link._id}.familyId`),
            source_page_id: requiredString(link.sourcePageId, `links/${link._id}.sourcePageId`),
            target_title: requiredString(link.targetTitle, `links/${link._id}.targetTitle`),
            target_page_id: asString(link.targetPageId),
          },
        }));

      case 'routines':
        return (tables.routines ?? []).map((routine) => ({
          id: routine._id,
          values: {
            id: routine._id,
            family_id: requiredString(routine.familyId, `routines/${routine._id}.familyId`),
            title: asString(routine.title) ?? '',
            title_locale: asString(routine.titleLocale),
            description: asString(routine.description),
            description_locale: asString(routine.descriptionLocale),
            frequency: requiredString(routine.frequency, `routines/${routine._id}.frequency`),
            day_of_week: asNumber(routine.dayOfWeek),
            days_of_week: typeof routine.dayOfWeek === 'number' ? [routine.dayOfWeek] : null,
            day_of_month: asNumber(routine.dayOfMonth),
            page_id: asString(routine.pageId),
            sort_order: asNumber(routine.sortOrder) ?? 0,
            is_active: asBooleanOr(routine.isActive, true),
            created_by: mapUser(routine.createdBy, `routines/${routine._id}.createdBy`),
          },
        }));

      case 'routine_completions':
        return (tables.routineCompletions ?? []).map((completion) => ({
          id: completion._id,
          values: {
            id: completion._id,
            family_id: requiredString(completion.familyId, `routineCompletions/${completion._id}.familyId`),
            routine_id: requiredString(completion.routineId, `routineCompletions/${completion._id}.routineId`),
            date: requiredString(completion.date, `routineCompletions/${completion._id}.date`),
            completed_by: mapUser(completion.completedBy, `routineCompletions/${completion._id}.completedBy`),
          },
        }));

      case 'tasks':
        return (tables.tasks ?? []).map((task) => ({
          id: task._id,
          values: {
            id: task._id,
            family_id: requiredString(task.familyId, `tasks/${task._id}.familyId`),
            title: asString(task.title) ?? '',
            title_locale: asString(task.titleLocale),
            note: asString(task.note),
            note_locale: asString(task.noteLocale),
            status: requiredString(task.status, `tasks/${task._id}.status`),
            due_date: asString(task.dueDate),
            created_by: mapUser(task.createdBy, `tasks/${task._id}.createdBy`),
            completed_at: asNumber(task.completedAt),
            created_at: requiredNumber(task.createdAt ?? task._creationTime, `tasks/${task._id}.createdAt`),
          },
        }));

      case 'recipes':
        return (tables.recipes ?? []).map((recipe) => ({
          id: recipe._id,
          values: {
            id: recipe._id,
            family_id: requiredString(recipe.familyId, `recipes/${recipe._id}.familyId`),
            title: asString(recipe.title) ?? '',
            title_locale: asString(recipe.titleLocale),
            status: requiredString(recipe.status, `recipes/${recipe._id}.status`),
            source_url: asString(recipe.sourceUrl) ?? '',
            normalized_source_url: asString(recipe.normalizedSourceUrl) ?? '',
            source_type: requiredString(recipe.sourceType, `recipes/${recipe._id}.sourceType`),
            source_domain: asString(recipe.sourceDomain) ?? '',
            source_name: asString(recipe.sourceName),
            source_image_url: asString(recipe.sourceImageUrl),
            source_image_storage_id: asString(recipe.sourceImageStorageId),
            source_language: asString(recipe.sourceLanguage),
            notes: asString(recipe.notes),
            notes_locale: asString(recipe.notesLocale),
            search_text: asString(recipe.searchText) ?? '',
            ingredient_count: asNumber(recipe.ingredientCount) ?? 0,
            step_count: asNumber(recipe.stepCount) ?? 0,
            created_by: mapUser(recipe.createdBy, `recipes/${recipe._id}.createdBy`),
            updated_by: mapUser(recipe.updatedBy, `recipes/${recipe._id}.updatedBy`),
            created_at: requiredNumber(recipe.createdAt ?? recipe._creationTime, `recipes/${recipe._id}.createdAt`),
            updated_at: requiredNumber(recipe.updatedAt ?? recipe._creationTime, `recipes/${recipe._id}.updatedAt`),
            reviewed_at: asNumber(recipe.reviewedAt),
            manually_edited_at: asNumber(recipe.manuallyEditedAt),
          },
        }));

      case 'recipe_ingredients':
        return (tables.recipeIngredients ?? []).map((ingredient) => ({
          id: ingredient._id,
          values: {
            id: ingredient._id,
            family_id: requiredString(ingredient.familyId, `recipeIngredients/${ingredient._id}.familyId`),
            recipe_id: requiredString(ingredient.recipeId, `recipeIngredients/${ingredient._id}.recipeId`),
            section: asString(ingredient.section),
            text: asString(ingredient.text) ?? '',
            source_locale: asString(ingredient.sourceLocale),
            sort_order: asNumber(ingredient.sortOrder) ?? 0,
          },
        }));

      case 'recipe_steps':
        return (tables.recipeSteps ?? []).map((step) => ({
          id: step._id,
          values: {
            id: step._id,
            family_id: requiredString(step.familyId, `recipeSteps/${step._id}.familyId`),
            recipe_id: requiredString(step.recipeId, `recipeSteps/${step._id}.recipeId`),
            section: asString(step.section),
            text: asString(step.text) ?? '',
            source_locale: asString(step.sourceLocale),
            sort_order: asNumber(step.sortOrder) ?? 0,
          },
        }));

      case 'recipe_import_jobs':
        return (tables.recipeImportJobs ?? []).map((job) => ({
          id: job._id,
          values: {
            id: job._id,
            family_id: requiredString(job.familyId, `recipeImportJobs/${job._id}.familyId`),
            recipe_id: requiredString(job.recipeId, `recipeImportJobs/${job._id}.recipeId`),
            source_url: asString(job.sourceUrl) ?? '',
            normalized_source_url: asString(job.normalizedSourceUrl) ?? '',
            source_type: requiredString(job.sourceType, `recipeImportJobs/${job._id}.sourceType`),
            source_domain: asString(job.sourceDomain) ?? '',
            target_locale: asString(job.targetLocale),
            pipeline_version: asNumber(job.pipelineVersion),
            created_by: mapUser(job.createdBy, `recipeImportJobs/${job._id}.createdBy`),
            status: requiredString(job.status, `recipeImportJobs/${job._id}.status`),
            stage: requiredString(job.stage, `recipeImportJobs/${job._id}.stage`),
            attempt_count: asNumber(job.attemptCount) ?? 0,
            lease_token: asString(job.leaseToken),
            lease_expires_at: asNumber(job.leaseExpiresAt),
            last_error_code: asString(job.lastErrorCode),
            last_error_message: asString(job.lastErrorMessage),
            created_at: requiredNumber(job.createdAt ?? job._creationTime, `recipeImportJobs/${job._id}.createdAt`),
            updated_at: requiredNumber(job.updatedAt ?? job._creationTime, `recipeImportJobs/${job._id}.updatedAt`),
          },
        }));

      case 'grocery_items':
        return (tables.groceryItems ?? []).map((item) => ({
          id: item._id,
          values: {
            id: item._id,
            family_id: requiredString(item.familyId, `groceryItems/${item._id}.familyId`),
            name: asString(item.name) ?? '',
            name_locale: asString(item.nameLocale),
            count: asNumber(item.count),
            quantity: asString(item.quantity),
            status: requiredString(item.status, `groceryItems/${item._id}.status`),
            added_by: mapUser(item.addedBy, `groceryItems/${item._id}.addedBy`),
            bought_at: asNumber(item.boughtAt),
            bought_by: mapUser(item.boughtBy, `groceryItems/${item._id}.boughtBy`),
            created_at: requiredNumber(item.createdAt ?? item._creationTime, `groceryItems/${item._id}.createdAt`),
          },
        }));

      case 'user_profiles':
        return (tables.userProfiles ?? []).map((profile) => ({
          id: profile._id,
          values: {
            id: profile._id,
            user_id: mapUser(profile.userId, `userProfiles/${profile._id}.userId`),
            display_name: asString(profile.displayName) ?? 'Member',
            locale: asString(profile.locale) ?? 'en',
            timezone: asString(profile.timezone) ?? 'Asia/Singapore',
            current_family_id: asString(profile.currentFamilyId),
            auto_translate_enabled: asBooleanOr(profile.autoTranslateEnabled, false),
            username: asString(profile.username),
          },
        }));

      case 'content_translations':
        return (tables.contentTranslations ?? []).map((translation) => {
          const status = requiredString(
            translation.status,
            `contentTranslations/${translation._id}.status`,
          );
          const values: Record<string, SqlValue> = {
            id: translation._id,
            family_id: requiredString(translation.familyId, `contentTranslations/${translation._id}.familyId`),
            entity_type: requiredString(translation.entityType, `contentTranslations/${translation._id}.entityType`),
            entity_id: requiredString(translation.entityId, `contentTranslations/${translation._id}.entityId`),
            field: requiredString(translation.field, `contentTranslations/${translation._id}.field`),
            target_locale: requiredString(translation.targetLocale, `contentTranslations/${translation._id}.targetLocale`),
            source_hash: requiredString(translation.sourceHash, `contentTranslations/${translation._id}.sourceHash`),
            generation: asNumber(translation.generation) ?? 0,
            status,
            detected_source_locale: null,
            normalized_source: null,
            translated_text: null,
            provider: null,
            model: null,
            error_code: null,
            retry_after: null,
            lease_expires_at: null,
            updated_at: requiredNumber(translation.updatedAt ?? translation._creationTime, `contentTranslations/${translation._id}.updatedAt`),
          };
          // Flatten the four-state Convex union into nullable columns.
          switch (status) {
            case 'pending':
              values.lease_expires_at = asNumber(translation.leaseExpiresAt);
              break;
            case 'ready':
              values.detected_source_locale = asString(translation.detectedSourceLocale);
              values.normalized_source = asString(translation.normalizedSource);
              values.translated_text = asString(translation.translatedText);
              values.provider = asString(translation.provider);
              values.model = asString(translation.model);
              break;
            case 'source_is_target':
              values.detected_source_locale = asString(translation.detectedSourceLocale);
              values.provider = asString(translation.provider);
              values.model = asString(translation.model);
              break;
            case 'failed':
              values.error_code = asString(translation.errorCode);
              values.retry_after = asNumber(translation.retryAfter);
              break;
            default:
              throw new MigrationError(
                `contentTranslations/${translation._id}: unknown status ${status}`,
              );
          }
          return { id: translation._id, values };
        });

      case 'api_keys':
        return (tables.apiKeys ?? []).map((key) => ({
          id: key._id,
          values: {
            id: key._id,
            key_hash: requiredString(key.keyHash, `apiKeys/${key._id}.keyHash`),
            key_prefix: null,
            family_id: requiredString(key.familyId, `apiKeys/${key._id}.familyId`),
            label: asString(key.label),
            created_by: mapUser(key.createdBy, `apiKeys/${key._id}.createdBy`),
            created_at: requiredNumber(key.createdAt ?? key._creationTime, `apiKeys/${key._id}.createdAt`),
            revoked_at: asNumber(key.revokedAt),
          },
        }));
    }
  };

  const planned = {} as Record<TableName, PlannedRow[]>;
  const counts = {} as Record<TableName, number>;
  for (const table of TABLE_ORDER) {
    planned[table] = rows(table);
    counts[table] = planned[table].length;
  }

  const sourceCounts: Record<string, number> = {};
  for (const [table, docs] of Object.entries(tables)) {
    sourceCounts[table] = docs.length;
  }

  const secretNames = (tables.secrets ?? [])
    .map((secret) => asString(secret.name))
    .filter((name): name is string => typeof name === 'string' && name.length > 0)
    .sort();

  const plan: MigrationPlan = {
    tables: planned,
    counts,
    sourceCounts,
    files,
    skippedStorageIds,
    unmappedUsers,
    secretNames,
    userMap,
    checksums: exp.checksums,
    skippedTables: exp.skippedTables,
    orphanTranslations,
    unknownTables: exp.unknownTables,
  };
  checkDuplicateKeys(plan);
  return plan;
}

// ─── SQL + manifest writing ──────────────────────────────────────────

const sqlLiteral = (value: SqlValue): string => {
  if (value === null) return 'NULL';
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new MigrationError(`Cannot write non-finite number ${String(value)} to SQL`);
    }
    return String(value);
  }
  if (Array.isArray(value)) return `'{${value.join(',')}}'`;
  if (value.includes('\u0000')) {
    throw new MigrationError('Postgres text cannot contain NUL bytes');
  }
  return `'${value.replace(/'/g, "''")}'`;
};

export function tableSql(table: TableName, rows: PlannedRow[]): string {
  const spec = TABLE_SPECS[table];
  const lines = [
    `-- ${table}: ${rows.length} row(s)`,
    '-- Generated by api/scripts/import-convex.ts. Idempotent; no transaction wrapper.',
  ];
  for (const row of rows) {
    const columns = spec.columns.map((column) => `"${column}"`).join(', ');
    const values = spec.columns
      .map((column) => {
        if (!(column in row.values)) {
          throw new MigrationError(
            `Internal error: ${table} row ${row.id} is missing column ${column}`,
          );
        }
        return sqlLiteral(row.values[column]);
      })
      .join(', ');
    lines.push(
      `INSERT INTO "${table}" (${columns}) VALUES (${values}) ON CONFLICT DO NOTHING;`,
    );
  }
  return `${lines.join('\n')}\n`;
}

const fileNumber = (index: number): string =>
  String((index + 1) * 10).padStart(3, '0');

export function sqlFileName(index: number, table: TableName): string {
  return `${fileNumber(index)}_${table}.sql`;
}

export interface RunMigrationOptions {
  outDir: string;
  dryRun?: boolean;
  uploader?: FileUploader;
}

export async function runMigration(
  exp: ConvexExport,
  rawUserMap: unknown,
  options: RunMigrationOptions,
): Promise<MigrationResult> {
  const plan = buildPlan(exp, rawUserMap);
  const outDir = resolve(options.outDir);
  await mkdir(outDir, { recursive: true });
  // Never leave a files SQL from an earlier run that could bypass the R2 gate.
  await rm(join(outDir, sqlFileName(TABLE_ORDER.indexOf('files'), 'files')), {
    force: true,
  });
  await rm(join(outDir, '040_files.pending.sql'), { force: true });

  const dryRun = options.dryRun === true;
  let pendingFilesSql: string | null = null;
  let uploaded = false;

  if (plan.files.length > 0 && options.uploader && !dryRun) {
    for (const file of plan.files) {
      await options.uploader.upload(file);
    }
    uploaded = true;
  }

  for (let index = 0; index < TABLE_ORDER.length; index += 1) {
    const table = TABLE_ORDER[index];
    if (table === 'files' && plan.files.length > 0 && !uploaded) {
      pendingFilesSql = `${fileNumber(index)}_files.pending.sql`;
      await writeFile(
        join(outDir, pendingFilesSql),
        `-- BLOCKED: upload every object in r2-manifest.json first, verify the\n` +
          `-- objects exist in R2, then rename this file to ${sqlFileName(index, 'files')}\n` +
          `-- and apply it before the pages/recipes SQL.\n` +
          tableSql(table, plan.tables[table]),
      );
      continue;
    }
    await writeFile(
      join(outDir, sqlFileName(index, table)),
      tableSql(table, plan.tables[table]),
    );
  }

  const manifest = {
    formatVersion: 1,
    sourceDir: exp.dir,
    dryRun,
    filesUploaded: uploaded,
    filesSqlPending: pendingFilesSql,
    tableOrder: TABLE_ORDER,
    counts: plan.counts,
    sourceCounts: plan.sourceCounts,
    skippedConvexTables: plan.skippedTables,
    orphanTranslations: plan.orphanTranslations,
    unknownConvexTables: plan.unknownTables,
    unmappedUsers: plan.unmappedUsers,
    skippedUnreferencedStorageIds: plan.skippedStorageIds,
    secretNames: plan.secretNames,
    checksums: plan.checksums,
    userMapEntries: Object.keys(plan.userMap).length,
    files: plan.files.map((file) => ({
      id: file.id,
      key: file.key,
      familyId: file.familyId,
      contentType: file.contentType,
      size: file.size,
      sha256: file.sha256,
    })),
  };
  const manifestPath = join(outDir, 'manifest.json');
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  await writeFile(
    join(outDir, 'r2-manifest.json'),
    `${JSON.stringify(
      {
        bucketEnv: 'R2_BUCKET',
        keyIsStorageId: true,
        uploaded,
        applyFilesSqlAfterUpload: pendingFilesSql !== null,
        objects: plan.files.map((file) => ({
          key: file.key,
          sourcePath: file.sourcePath,
          contentType: file.contentType,
          size: file.size,
          sha256: file.sha256,
          familyId: file.familyId,
        })),
      },
      null,
      2,
    )}\n`,
  );

  await writeFile(
    join(outDir, 'secrets.required.json'),
    `${JSON.stringify(
      {
        note: 'Convex `secrets` rows are configuration, not data. Set these as Railway env vars; values are never written by this script.',
        names: plan.secretNames,
      },
      null,
      2,
    )}\n`,
  );

  return {
    outDir,
    counts: plan.counts,
    files: plan.files,
    pendingFilesSql,
    manifestPath,
  };
}

// ─── R2 uploader ─────────────────────────────────────────────────────

export interface R2Config {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export function r2ConfigFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): R2Config | null {
  const keys = [
    'R2_ENDPOINT',
    'R2_BUCKET',
    'R2_ACCESS_KEY_ID',
    'R2_SECRET_ACCESS_KEY',
  ] as const;
  const present = keys.filter((key) => {
    const value = env[key];
    return value !== undefined && value !== '';
  });
  if (present.length === 0) return null;
  if (present.length !== keys.length) {
    throw new MigrationError(
      `Incomplete R2 configuration: missing ${keys
        .filter((key) => !present.includes(key))
        .join(', ')}`,
    );
  }
  return {
    endpoint: env.R2_ENDPOINT as string,
    bucket: env.R2_BUCKET as string,
    accessKeyId: env.R2_ACCESS_KEY_ID as string,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY as string,
  };
}

export function createR2Uploader(config: R2Config): FileUploader {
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
    async upload(file) {
      const body = await readFile(file.sourcePath);
      await client.send(
        new PutObjectCommand({
          Bucket: config.bucket,
          Key: file.key,
          Body: body,
          ContentType: file.contentType,
        }),
      );
      // INSERT files rows only after the object is confirmed in R2.
      const head = await client.send(
        new HeadObjectCommand({ Bucket: config.bucket, Key: file.key }),
      );
      if (head.ContentLength !== undefined && head.ContentLength !== file.size) {
        throw new MigrationError(
          `R2 HEAD ${file.key} returned ${head.ContentLength} bytes, expected ${file.size}`,
        );
      }
    },
  };
}

// ─── CLI ─────────────────────────────────────────────────────────────

interface CliOptions {
  input?: string;
  out?: string;
  userMap?: string;
  dryRun: boolean;
  help: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = { dryRun: false, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const [flag, inline] = arg.includes('=') ? arg.split(/=(.*)/s, 2) : [arg, undefined];
    const value = (): string => {
      if (inline !== undefined) return inline;
      const next = argv[index + 1];
      if (next === undefined) throw new MigrationError(`Missing value for ${flag}`);
      index += 1;
      return next;
    };
    switch (flag) {
      case '--in':
        options.input = value();
        break;
      case '--out':
        options.out = value();
        break;
      case '--user-map':
        options.userMap = value();
        break;
      case '--dry-run':
        options.dryRun = true;
        break;
      case '--help':
      case '-h':
        options.help = true;
        break;
      default:
        throw new MigrationError(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

const HELP = `Usage: npx tsx api/scripts/import-convex.ts --in <export-dir> --user-map <clerk-map.json> --out <sql-dir> [--dry-run]

  --in         Unzipped Convex export directory (<table>/documents.jsonl + _storage/)
  --user-map   JSON object mapping Convex user _id -> Clerk user ID
  --out        Directory for per-table SQL, manifest.json, r2-manifest.json
  --dry-run    Never upload to R2; emit files.pending.sql + manifest instead

The Convex CLI downloads a ZIP even with --path dir/: unzip it first.
Expected layout is documented in docs/runbooks/cutover.md.`;

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(HELP);
    return;
  }
  if (!options.input || !options.out) {
    throw new MigrationError(`--in and --out are required\n\n${HELP}`);
  }
  if (!options.userMap) {
    throw new MigrationError(
      '--user-map is required: users.id must be the Clerk user ID (see api/scripts/clerk-migrate-users.ts)',
    );
  }

  const exp = await loadExport(options.input);
  const userMap = await readUserMapFile(options.userMap);
  const r2 = options.dryRun ? null : r2ConfigFromEnv();
  const result = await runMigration(exp, userMap, {
    outDir: options.out,
    dryRun: options.dryRun,
    ...(r2 ? { uploader: createR2Uploader(r2) } : {}),
  });

  console.log(
    JSON.stringify(
      {
        level: 'info',
        msg: 'convex_import_planned',
        outDir: result.outDir,
        counts: result.counts,
        skippedUnreferencedStorageIds: exp.storage.size - result.files.length,
        files: result.files.length,
        r2Uploaded: r2 !== null && !options.dryRun,
        filesSqlPending: result.pendingFilesSql,
        manifest: result.manifestPath,
      },
      null,
      2,
    ),
  );
  if (result.pendingFilesSql) {
    console.log(
      `R2 is not configured (or --dry-run): upload r2-manifest.json, then apply ${result.pendingFilesSql} as files.sql before pages/recipes.`,
    );
  }
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(JSON.stringify({ level: 'error', msg: 'convex_import_failed', message }));
    process.exitCode = 1;
  });
}
