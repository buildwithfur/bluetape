import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { createLoginSchema, FamilyMember } from '@bluetape/core/contracts';
import { LoginRefused, type ClerkLogins } from '../auth/clerkAdmin.js';
import type { Database } from '../db/client.js';
import { familyMembers, userProfiles } from '../db/schema.js';
import { AppError } from '../lib/errors.js';
import { loadMembership, toMember } from './families.js';
import {
  canResetPassword,
  ensureUserRow,
  getMembership,
  getProfile,
  requireAdmin,
  requireProfile,
  roleFor,
} from './permissions.js';

async function withRefusals<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (!(error instanceof LoginRefused)) throw error;
    const { reason } = error;
    throw reason === 'usernameTaken'
      ? new AppError(409, 'conflict', 'That username is taken', { reason })
      : new AppError(400, 'bad_request', `Clerk refused the ${reason}`, { reason });
  }
}

/**
 * Makes a login for someone without an email, already in the family as a plain
 * member. Sending the same request again finishes the first one.
 */
export async function createLogin(
  db: Database,
  clerk: ClerkLogins,
  familyId: string,
  callerUserId: string,
  input: z.output<typeof createLoginSchema>,
): Promise<FamilyMember> {
  const caller = await requireAdmin(db, familyId, callerUserId);
  const { locale, timezone } = await requireProfile(db, callerUserId);
  const { displayName, username, password } = input;

  const userId = await withRefusals(
    clerk.createLogin({ key: `${familyId}:${input.requestId}`, username, password }),
  );
  await db.transaction(async (tx) => {
    await ensureUserRow(tx, userId);
    const login = {
      displayName,
      username,
      loginFamilyId: familyId,
      ageConfirmedAt: Date.now(),
    };
    await tx
      .insert(userProfiles)
      .values({
        id: randomUUID(),
        userId,
        locale,
        timezone,
        currentFamilyId: familyId,
        ...login,
      })
      .onConflictDoUpdate({ target: userProfiles.userId, set: login });
    await tx
      .insert(familyMembers)
      .values({
        id: randomUUID(),
        familyId,
        userId,
        role: 'user',
        displayName,
        joinedAt: Date.now(),
        invitedBy: callerUserId,
      })
      .onConflictDoUpdate({
        target: [familyMembers.familyId, familyMembers.userId],
        set: { displayName },
      });
  });

  const membership = await getMembership(db, familyId, userId);
  return toMember(caller, membership!, await getProfile(db, userId));
}

/**
 * Gives a member a new password. Only the family that made the login may, and
 * only while the person has no sign-in of their own: otherwise an admin could
 * take over someone's account.
 */
export async function resetPassword(
  db: Database,
  clerk: ClerkLogins,
  familyId: string,
  callerUserId: string,
  targetUserId: string,
  password: string,
): Promise<void> {
  const { family, role } = await requireAdmin(db, familyId, callerUserId);
  const membership = await loadMembership(db, familyId, targetUserId);
  const profile = await getProfile(db, targetUserId);
  if (
    callerUserId === targetUserId ||
    profile?.loginFamilyId !== familyId ||
    !canResetPassword(role, roleFor(family, membership, targetUserId)) ||
    !(await clerk.hasOnlyPassword(targetUserId))
  ) {
    throw new AppError(403, 'forbidden', "You can't reset this person's password");
  }
  await withRefusals(clerk.resetPassword(targetUserId, password));
}
