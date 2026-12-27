import { z } from 'zod';
import { idSchema } from './common.js';

/**
 * File metadata returned after an authenticated upload. The binary is served
 * from `url`; the R2 key is never exposed.
 */
export const uploadedFileSchema = z.object({
  fileId: idSchema,
  url: z.string(),
  contentType: z.string(),
  size: z.number().int().nonnegative(),
});

export type UploadedFile = z.infer<typeof uploadedFileSchema>;

export const FILE_CONTENT_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
] as const;

export type FileContentType = (typeof FILE_CONTENT_TYPES)[number];

export const MAX_FILE_BYTES = 15 * 1024 * 1024;
