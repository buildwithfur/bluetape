import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { and, desc, eq, isNull } from 'drizzle-orm';
import type {
  ApiKey,
  CreatedApiKey,
  RevokedApiKey,
} from '@bluetape/core/contracts';
import type { Database } from '../db/client.js';
import { apiKeys } from '../db/schema.js';
import { AppError } from '../lib/errors.js';
import { requireOwner } from './permissions.js';

function hashKey(plaintext: string): string {
  return createHash('sha256').update(plaintext).digest('hex');
}

/**
 * Owner-only list. Only metadata leaves the server; the hash never does.
 * Revoked keys are hidden from the active list.
 */
export async function listApiKeys(
  db: Database,
  familyId: string,
  userId: string,
): Promise<ApiKey[]> {
  await requireOwner(db, familyId, userId);

  const rows = await db
    .select()
    .from(apiKeys)
    .where(and(eq(apiKeys.familyId, familyId), isNull(apiKeys.revokedAt)))
    .orderBy(desc(apiKeys.createdAt));

  return rows.map((row) => ({
    id: row.id,
    label: row.label,
    createdAt: row.createdAt,
  }));
}

/**
 * Creates a key bound to the authorized family. The plaintext is returned
 * once; only its SHA-256 hash is persisted.
 */
export async function createApiKey(
  db: Database,
  familyId: string,
  userId: string,
  label?: string,
): Promise<CreatedApiKey> {
  await requireOwner(db, familyId, userId);

  const plaintext = randomBytes(32).toString('hex');
  const createdAt = Date.now();

  const [row] = await db
    .insert(apiKeys)
    .values({
      id: randomUUID(),
      keyHash: hashKey(plaintext),
      keyPrefix: plaintext.slice(0, 8),
      familyId,
      label: label?.trim() || null,
      createdBy: userId,
      createdAt,
      revokedAt: null,
    })
    .returning();

  return {
    key: plaintext,
    apiKey: {
      id: row.id,
      label: row.label,
      createdAt: row.createdAt,
    },
  };
}

/**
 * Revokes a key. The key's own `familyId` is the authorization scope, so a
 * caller can never revoke another family's key by guessing its ID.
 */
export async function revokeApiKey(
  db: Database,
  keyId: string,
  userId: string,
): Promise<RevokedApiKey> {
  const [key] = await db
    .select()
    .from(apiKeys)
    .where(eq(apiKeys.id, keyId))
    .limit(1);
  if (!key) {
    throw new AppError(404, 'not_found', 'API key not found');
  }

  await requireOwner(db, key.familyId, userId);

  if (key.revokedAt !== null) {
    return { id: key.id, revokedAt: key.revokedAt };
  }

  const [revoked] = await db
    .update(apiKeys)
    .set({ revokedAt: Date.now() })
    .where(eq(apiKeys.id, key.id))
    .returning();

  return { id: revoked.id, revokedAt: revoked.revokedAt ?? Date.now() };
}
