import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import {
  FILE_CONTENT_TYPES,
  MAX_FILE_BYTES,
  type FileContentType,
  type UploadedFile,
} from '@bluetape/core/contracts/files';
import type { Database } from '../db/client.js';
import { files } from '../db/schema.js';
import { AppError } from '../lib/errors.js';
import type { R2Storage, StoredObject } from '../storage/r2.js';
import { requireMember } from './permissions.js';
import { requireActiveFamily } from './today.js';

export type PhotoStorage = Pick<R2Storage, 'deleteObject'>;

/** Removes photos whose rows are gone. A photo left behind is logged, not thrown. */
export async function deletePhotos(
  storage: PhotoStorage | undefined,
  keys: string[],
): Promise<void> {
  if (!storage) return;
  const results = await Promise.allSettled(keys.map((key) => storage.deleteObject(key)));
  const failed = keys.filter((_, i) => results[i]?.status === 'rejected');
  if (failed.length > 0) {
    console.error(JSON.stringify({ level: 'error', msg: 'photos_not_deleted', keys: failed }));
  }
}

export interface RegisteredFile {
  id: string;
  familyId: string;
  uploadedBy?: string | null;
  contentType: string;
  size: number;
}

export interface FileRecord {
  row: typeof files.$inferSelect;
  object: StoredObject;
}

function normalizeContentType(value: string | undefined): FileContentType {
  const contentType = (value ?? '').split(';', 1)[0]?.trim().toLowerCase();
  if (!FILE_CONTENT_TYPES.includes(contentType as FileContentType)) {
    throw new AppError(
      415,
      'bad_request',
      'Unsupported file type',
    );
  }
  return contentType as FileContentType;
}

/**
 * Authenticated upload to R2. The family comes from the caller's active
 * membership, never from the request body. The R2 key is the file ID.
 */
export async function uploadFile(
  db: Database,
  storage: R2Storage,
  userId: string,
  contentTypeHeader: string | undefined,
  bytes: Uint8Array,
): Promise<UploadedFile> {
  if (bytes.byteLength === 0) {
    throw new AppError(400, 'bad_request', 'File is empty');
  }
  if (bytes.byteLength > MAX_FILE_BYTES) {
    throw new AppError(413, 'bad_request', 'File is too large');
  }

  const contentType = normalizeContentType(contentTypeHeader);
  const { familyId } = await requireActiveFamily(db, userId);
  const id = randomUUID();

  await storage.putObject(id, bytes, contentType);
  try {
    await db.insert(files).values({
      id,
      key: id,
      familyId,
      uploadedBy: userId,
      contentType,
      size: bytes.byteLength,
      status: 'ready',
      createdAt: Date.now(),
    });
  } catch (error) {
    await storage.deleteObject(id).catch(() => undefined);
    throw error;
  }

  return {
    fileId: id,
    url: `/api/v1/files/${id}`,
    contentType,
    size: bytes.byteLength,
  };
}

/**
 * Family-scoped read. A storage ID alone is never authorization: the file row
 * resolves the family and the caller must be an active member.
 */
export async function getFile(
  db: Database,
  storage: R2Storage,
  userId: string,
  fileId: string,
): Promise<FileRecord> {
  const [row] = await db.select().from(files).where(eq(files.id, fileId)).limit(1);
  if (!row) {
    throw new AppError(404, 'not_found', 'File not found');
  }

  await requireMember(db, row.familyId, userId);
  const object = await storage.getObject(row.key);
  if (!object) {
    throw new AppError(404, 'not_found', 'File not found');
  }

  return { row, object };
}

/**
 * Creates the metadata row for an object already stored by the recipe worker.
 * Idempotent: a retried callback must not duplicate the row. The worker lane
 * passes the family from the import job, never from the worker request body.
 */
export async function registerFile(
  db: Database,
  input: RegisteredFile,
): Promise<void> {
  await db
    .insert(files)
    .values({
      id: input.id,
      key: input.id,
      familyId: input.familyId,
      uploadedBy: input.uploadedBy ?? null,
      contentType: input.contentType,
      size: input.size,
      status: 'ready',
      createdAt: Date.now(),
    })
    .onConflictDoNothing();
}
