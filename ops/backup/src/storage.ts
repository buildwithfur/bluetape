import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { required } from './env.ts';

export interface StoredFile {
  key: string;
  size: number;
  etag: string;
  modifiedAt: Date;
}

export interface Storage {
  list(prefix: string): Promise<StoredFile[]>;
  /** Returns `null` when the key does not exist. */
  get(key: string): Promise<{ body: Buffer; contentType?: string } | null>;
  put(key: string, body: Buffer, contentType?: string): Promise<void>;
  delete(key: string): Promise<void>;
}

/** A bucket described by `<prefix>_S3_ENDPOINT`, `_BUCKET`, `_ACCESS_KEY_ID` and `_SECRET_ACCESS_KEY`. */
export function bucketFromEnv(prefix: string): Storage {
  const Bucket = required(`${prefix}_S3_BUCKET`);
  const s3 = new S3Client({
    region: 'auto',
    endpoint: required(`${prefix}_S3_ENDPOINT`),
    forcePathStyle: true,
    credentials: {
      accessKeyId: required(`${prefix}_S3_ACCESS_KEY_ID`),
      secretAccessKey: required(`${prefix}_S3_SECRET_ACCESS_KEY`),
    },
  });

  return {
    async list(prefix) {
      const files: StoredFile[] = [];
      let token: string | undefined;
      do {
        const page = await s3.send(
          new ListObjectsV2Command({ Bucket, Prefix: prefix, ContinuationToken: token }),
        );
        for (const item of page.Contents ?? []) {
          files.push({
            key: item.Key!,
            size: item.Size!,
            etag: item.ETag!,
            modifiedAt: item.LastModified!,
          });
        }
        token = page.NextContinuationToken;
      } while (token);
      return files;
    },

    async get(key) {
      try {
        const result = await s3.send(new GetObjectCommand({ Bucket, Key: key }));
        return {
          body: Buffer.from(await result.Body!.transformToByteArray()),
          contentType: result.ContentType,
        };
      } catch (error) {
        if (error instanceof NoSuchKey) return null;
        throw error;
      }
    },

    async put(key, body, contentType) {
      await s3.send(
        new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: contentType }),
      );
    },

    async delete(key) {
      await s3.send(new DeleteObjectCommand({ Bucket, Key: key }));
    },
  };
}
