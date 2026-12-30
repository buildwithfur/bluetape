import { createHash } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import type { Context, MiddlewareHandler } from 'hono';
import type { Database } from '../db/client.js';
import { apiKeys } from '../db/schema.js';
import { AppError } from '../lib/errors.js';

/**
 * Hono variables for the public (`/api/v1/public/*`) surface. The API key is
 * the only family authority here: `familyId` is resolved from the key row and
 * is never read from a request body or query string.
 */
export interface ApiKeyEnv {
  Variables: {
    keyId: string;
    familyId: string;
  };
}

/** SHA-256 hex digest, matching how `services/apiKeys.ts` stores secrets. */
export function hashApiKey(plaintext: string): string {
  return createHash('sha256').update(plaintext).digest('hex');
}

function bearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  const token = match?.[1]?.trim();
  return token ? token : null;
}

/**
 * Resolves `Authorization: Bearer <key>` to `{ keyId, familyId }`.
 *
 * Missing, malformed, unknown, and revoked keys all fail closed with a 401 so
 * the surface never falls back to an anonymous or caller-supplied family.
 */
export function apiKeyMiddleware(db: Database): MiddlewareHandler<ApiKeyEnv> {
  return async (c, next) => {
    const token = bearerToken(c.req.header('authorization'));
    if (!token) {
      throw new AppError(401, 'unauthorized', 'API key required');
    }

    const [key] = await db
      .select()
      .from(apiKeys)
      .where(
        and(
          eq(apiKeys.keyHash, hashApiKey(token)),
          isNull(apiKeys.revokedAt),
        ),
      )
      .limit(1);

    if (!key) {
      throw new AppError(401, 'unauthorized', 'Invalid or revoked API key');
    }

    c.set('keyId', key.id);
    c.set('familyId', key.familyId);
    await next();
  };
}

/** Returns the key binding resolved by `apiKeyMiddleware`, or throws 401. */
export function requireApiKey(c: Context<ApiKeyEnv>): {
  keyId: string;
  familyId: string;
} {
  const keyId = c.get('keyId');
  const familyId = c.get('familyId');
  if (!keyId || !familyId) {
    throw new AppError(401, 'unauthorized', 'API key required');
  }
  return { keyId, familyId };
}
