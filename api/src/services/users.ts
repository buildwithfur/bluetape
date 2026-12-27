import { randomUUID } from 'node:crypto';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import {
  apiKeys,
  deletionRequests,
  families,
  familyMembers,
  userProfiles,
  users,
} from '../db/schema.js';

/** The subset of a Clerk user that the local mirror keeps. */
export interface ClerkUserInput {
  id: string;
  email?: string | null;
  name?: string | null;
  /** Unix epoch milliseconds from Clerk; defaults to now for the first insert. */
  createdAt?: number;
}

const AUDIT_TABLE = sql`to_regclass('public.deletion_requests')`;

/**
 * Mirrors a Clerk webhook user into the local `users` row.
 *
 * Clerk owns identity, so this row carries no credentials. `created_at` is
 * written only on insert: an update event must not rewrite signup history.
 */
export async function upsertUserFromClerk(
  db: Database,
  input: ClerkUserInput,
): Promise<void> {
  const email = input.email?.trim() || null;
  const name = input.name?.trim() || null;

  await db
    .insert(users)
    .values({
      id: input.id,
      email,
      name,
      createdAt: input.createdAt ?? Date.now(),
    })
    .onConflictDoUpdate({
      target: users.id,
      set: { email, name },
    });
}

/** Families owned by the user; owning one blocks account deletion. */
export async function listOwnedFamilies(
  db: Database,
  userId: string,
): Promise<Array<{ id: string; name: string }>> {
  return db
    .select({ id: families.id, name: families.name })
    .from(families)
    .where(eq(families.ownerUserId, userId));
}

export interface DeleteUserResult {
  /**
   * True when the `users` row was removed. False when the user owns a family:
   * `families.owner_user_id` has no cascade, so the identity mirror must stay
   * until ownership is transferred.
   */
  userDeleted: boolean;
  /** Families that blocked the `users` delete. */
  ownedFamilyIds: string[];
  /** True when a `deletion_requests` audit row was written. */
  auditRecorded: boolean;
}

/**
 * Deletes one account's local footprint inside a single transaction:
 *
 * 1. Revokes every API key the user created (the row survives so the family
 *    keeps an audit trail; a revoked key fails closed at the middleware).
 * 2. Deletes the user's memberships and profile.
 * 3. Deletes the `users` row, which nulls every content `created_by` FK
 *    (`ON DELETE SET NULL`) and thereby anonymizes authored content.
 * 4. Records a `deletion_requests` audit row when that optional table exists.
 *
 * The Clerk identity is deleted by the caller *before* this runs. This function
 * never deletes a family: the account route rejects owners, and the Clerk
 * webhook is best-effort for dashboard deletions. Shared family content —
 * including R2 photos — stays.
 */
export async function deleteUserAccount(
  db: Database,
  userId: string,
): Promise<DeleteUserResult> {
  return db.transaction(async (tx) => {
    const owned = await tx
      .select({ id: families.id })
      .from(families)
      .where(eq(families.ownerUserId, userId));

    const now = Date.now();

    // Revoke rather than delete: the key row is family history, and the
    // middleware already treats `revoked_at` as an invalid credential.
    await tx
      .update(apiKeys)
      .set({ revokedAt: now })
      .where(and(eq(apiKeys.createdBy, userId), isNull(apiKeys.revokedAt)));

    await tx.delete(familyMembers).where(eq(familyMembers.userId, userId));
    await tx.delete(userProfiles).where(eq(userProfiles.userId, userId));

    let userDeleted = false;
    if (owned.length === 0) {
      const removed = await tx
        .delete(users)
        .where(eq(users.id, userId))
        .returning({ id: users.id });
      userDeleted = removed.length > 0;
    }

    // Optional audit table from the v2 migration. Checking `to_regclass` keeps
    // a partially migrated database working instead of failing the deletion.
    let auditRecorded = false;
    if (userDeleted) {
      const auditTable = await tx.execute<{ present: boolean }>(
        sql`select ${AUDIT_TABLE} is not null as present`,
      );
      if (auditTable.rows[0]?.present) {
        await tx.insert(deletionRequests).values({
          id: randomUUID(),
          userId,
          requestedAt: now,
          completedAt: now,
        });
        auditRecorded = true;
      }
    }

    return {
      userDeleted,
      ownedFamilyIds: owned.map((family) => family.id),
      auditRecorded,
    };
  });
}
