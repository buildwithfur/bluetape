import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, isNull, ne, notInArray, type SQL } from 'drizzle-orm';
import type { AccountDeletionPreview } from '@bluetape/core/contracts';
import type { Database } from '../db/client.js';
import {
  apiKeys,
  deletionRequests,
  families,
  familyMembers,
  routines,
  tasks,
  users,
} from '../db/schema.js';
import { countContents, deleteFamilyRows } from './families.js';
import { deletePhotos, type PhotoStorage } from './files.js';

/** The subset of a Clerk user that the local mirror keeps. */
export interface ClerkUserInput {
  id: string;
  email?: string | null;
  name?: string | null;
  /** Unix epoch milliseconds from Clerk; defaults to now for the first insert. */
  createdAt?: number;
}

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

interface OwnedFamily {
  id: string;
  name: string;
  /** Who takes the family over; null when nobody else is in it. */
  successor: { userId: string; displayName: string } | null;
}

/**
 * The families a person owns and who would take each one over: the
 * longest-standing admin, or else the longest-standing member. Someone who
 * hasn't joined can't take over.
 */
async function ownedFamilies(
  db: Pick<Database, 'select'>,
  userId: string,
): Promise<OwnedFamily[]> {
  const owned = await db
    .select({ id: families.id, name: families.name })
    .from(families)
    .where(eq(families.ownerUserId, userId))
    .orderBy(asc(families.id));

  const result: OwnedFamily[] = [];
  for (const family of owned) {
    const [successor] = await db
      .select({
        userId: familyMembers.userId,
        displayName: familyMembers.displayName,
      })
      .from(familyMembers)
      .where(
        and(
          eq(familyMembers.familyId, family.id),
          ne(familyMembers.userId, userId),
          eq(familyMembers.waiting, false),
        ),
      )
      .orderBy(
        desc(eq(familyMembers.role, 'admin')),
        asc(familyMembers.joinedAt),
        asc(familyMembers.id),
      )
      .limit(1);
    result.push({ ...family, successor: successor ?? null });
  }
  return result;
}

/** What deleting the account would do to the families the person owns. */
export async function previewAccountDeletion(
  db: Database,
  userId: string,
): Promise<AccountDeletionPreview> {
  const owned = await ownedFamilies(db, userId);
  const goingToo = owned.filter(({ successor }) => !successor).map(({ id }) => id);
  const mine = (table: typeof tasks | typeof routines, open: SQL) =>
    db.$count(
      table,
      and(
        eq(table.assigneeId, userId),
        open,
        goingToo.length > 0 ? notInArray(table.familyId, goingToo) : undefined,
      ),
    );
  return {
    tasks:
      (await mine(tasks, eq(tasks.status, 'pending'))) +
      (await mine(routines, eq(routines.isActive, true))),
    ownedFamilies: await Promise.all(
      owned.map(async ({ id, name, successor }) => ({
        id,
        name,
        newOwner: successor?.displayName ?? null,
        contents: successor ? null : await countContents(db, id),
      })),
    ),
  };
}

/**
 * Deletes one account's local footprint inside a single transaction:
 *
 * 1. Hands each owned family to its successor. A family with nobody else in it
 *    is deleted with everything in it.
 * 2. Revokes every API key the user created (the row survives so the family
 *    keeps an audit trail; a revoked key fails closed at the middleware).
 * 3. Deletes the `users` row, which cascades to memberships and the profile
 *    and nulls every content `created_by` FK, anonymizing authored content.
 * 4. Records a `deletion_requests` audit row.
 *
 * The account route and Clerk's `user.deleted` webhook both call this for the
 * same person, so a second run finds nothing left to do. Photos are removed
 * from storage only after the commit: a rollback must not lose them.
 */
export async function deleteUserAccount(
  db: Database,
  storage: PhotoStorage | undefined,
  userId: string,
): Promise<void> {
  const photoKeys = await db.transaction(async (tx) => {
    // Locked so that nobody joins, and no second run starts, in between.
    await tx
      .select({ id: families.id })
      .from(families)
      .where(eq(families.ownerUserId, userId))
      .orderBy(asc(families.id))
      .for('update');

    const keys: string[] = [];
    for (const { id, successor } of await ownedFamilies(tx, userId)) {
      if (successor) {
        await tx
          .update(families)
          .set({ ownerUserId: successor.userId })
          .where(eq(families.id, id));
        await tx
          .update(familyMembers)
          .set({ role: 'admin' })
          .where(
            and(
              eq(familyMembers.familyId, id),
              eq(familyMembers.userId, successor.userId),
            ),
          );
      } else {
        keys.push(...(await deleteFamilyRows(tx, id)));
      }
    }

    const now = Date.now();
    await tx
      .update(apiKeys)
      .set({ revokedAt: now })
      .where(and(eq(apiKeys.createdBy, userId), isNull(apiKeys.revokedAt)));

    const removed = await tx
      .delete(users)
      .where(eq(users.id, userId))
      .returning({ id: users.id });
    if (removed.length > 0) {
      await tx.insert(deletionRequests).values({
        id: randomUUID(),
        userId,
        requestedAt: now,
        completedAt: now,
      });
    }
    return keys;
  });

  await deletePhotos(storage, photoKeys);
}
