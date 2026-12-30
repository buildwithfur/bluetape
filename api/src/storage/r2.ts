import {
  DeleteObjectCommand,
  GetObjectCommand,
  NoSuchKey,
  NotFound,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { Env } from '../env.js';

export interface R2Config {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export interface StoredObject {
  body: Uint8Array;
  contentType?: string;
  contentLength?: number;
  etag?: string;
}

export interface R2Storage {
  putObject(key: string, body: Uint8Array, contentType: string): Promise<void>;
  /** Returns `null` when the key does not exist. */
  getObject(key: string): Promise<StoredObject | null>;
  deleteObject(key: string): Promise<void>;
}

const isMissingKey = (error: unknown): boolean =>
  error instanceof NoSuchKey ||
  error instanceof NotFound ||
  (typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error.name === 'NoSuchKey' || error.name === 'NotFound'));

/**
 * R2 over the S3 API. The bucket stays private: reads go through the API so
 * every file is authorized against its family membership (v1 plan §5.4).
 *
 * Objects are buffered rather than streamed; routes cap uploads at 15 MB.
 */
export function createR2Storage(config: R2Config): R2Storage {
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
    async putObject(key, body, contentType) {
      await client.send(
        new PutObjectCommand({
          Bucket: config.bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
        }),
      );
    },

    async getObject(key) {
      try {
        const result = await client.send(
          new GetObjectCommand({ Bucket: config.bucket, Key: key }),
        );

        if (!result.Body) {
          return null;
        }

        const body = await result.Body.transformToByteArray();
        return {
          body,
          ...(result.ContentType ? { contentType: result.ContentType } : {}),
          ...(result.ContentLength !== undefined
            ? { contentLength: result.ContentLength }
            : {}),
          ...(result.ETag ? { etag: result.ETag } : {}),
        };
      } catch (error) {
        if (isMissingKey(error)) {
          return null;
        }
        throw error;
      }
    },

    async deleteObject(key) {
      // S3/R2 deletes are idempotent; deleting a missing key is not an error.
      await client.send(
        new DeleteObjectCommand({ Bucket: config.bucket, Key: key }),
      );
    },
  };
}

/**
 * Builds storage from validated env. File routes call this once at startup
 * (L5); until R2 is configured, uploads must fail loudly rather than fall back
 * to local disk.
 */
export function createR2StorageFromEnv(
  env: Pick<
    Env,
    'R2_ENDPOINT' | 'R2_BUCKET' | 'R2_ACCESS_KEY_ID' | 'R2_SECRET_ACCESS_KEY'
  >,
): R2Storage {
  const { R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } =
    env;

  if (
    !R2_ENDPOINT ||
    !R2_BUCKET ||
    !R2_ACCESS_KEY_ID ||
    !R2_SECRET_ACCESS_KEY
  ) {
    throw new Error(
      'R2 storage is not configured: set R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY',
    );
  }

  return createR2Storage({
    endpoint: R2_ENDPOINT,
    bucket: R2_BUCKET,
    accessKeyId: R2_ACCESS_KEY_ID,
    secretAccessKey: R2_SECRET_ACCESS_KEY,
  });
}
