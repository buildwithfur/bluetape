import { Hono } from 'hono';
import { MAX_FILE_BYTES } from '@bluetape/core/contracts/files';
import type { Database } from '../db/client.js';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import { AppError } from '../lib/errors.js';
import type { R2Storage } from '../storage/r2.js';
import { getFile, uploadFile } from '../services/files.js';

export interface FileRoutesOptions {
  storage: R2Storage;
}

/**
 * Authenticated file upload/read, mounted at `/api/v1/files`.
 *
 * Uploads are raw bytes with a content-type allowlist; reads are private and
 * family-scoped. The R2 key is never exposed to clients.
 */
export function createFileRoutes(
  db: Database,
  { storage }: FileRoutesOptions,
): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.post('/', async (c) => {
    const userId = requireUserId(c);
    const declaredLength = Number(c.req.header('content-length') ?? '0');
    if (Number.isFinite(declaredLength) && declaredLength > MAX_FILE_BYTES) {
      throw new AppError(413, 'bad_request', 'File is too large');
    }

    const bytes = new Uint8Array(await c.req.arrayBuffer());
    const file = await uploadFile(
      db,
      storage,
      userId,
      c.req.header('content-type'),
      bytes,
    );
    return c.json(file, 201);
  });

  routes.get('/:id', async (c) => {
    const userId = requireUserId(c);
    const { row, object } = await getFile(db, storage, userId, c.req.param('id'));

    const headers = new Headers({
      'Content-Type': row.contentType,
      'Content-Length': String(object.contentLength ?? row.size),
      'Cache-Control': 'private, max-age=31536000, immutable',
      ETag: object.etag ?? `"${row.id}"`,
      'X-Content-Type-Options': 'nosniff',
    });

    return new Response(object.body, { status: 200, headers });
  });

  return routes;
}
