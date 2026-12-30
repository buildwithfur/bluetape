import { z } from 'zod';
import { idSchema, unixMsSchema } from './common.js';

/**
 * Per-family agent API keys. A key is bound to exactly one family when the
 * owner creates it; the plaintext secret is returned once and only its
 * SHA-256 hash is stored.
 */

export const apiKeySchema = z.object({
  id: idSchema,
  label: z.string().nullable(),
  createdAt: unixMsSchema,
});

export type ApiKey = z.infer<typeof apiKeySchema>;

export const createdApiKeySchema = z.object({
  /** Plaintext secret, returned exactly once at creation. */
  key: z.string().min(1),
  apiKey: apiKeySchema,
});

export type CreatedApiKey = z.infer<typeof createdApiKeySchema>;

export const revokedApiKeySchema = z.object({
  id: idSchema,
  revokedAt: unixMsSchema,
});

export type RevokedApiKey = z.infer<typeof revokedApiKeySchema>;

export const createApiKeySchema = z.object({
  label: z.string().trim().min(1).max(100).optional(),
});

export type CreateApiKeyInput = z.infer<typeof createApiKeySchema>;
