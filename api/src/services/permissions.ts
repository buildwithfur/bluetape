import { and, eq } from 'drizzle-orm';
import { AI_CONSENT_VERSION, TEXT_CONSENT_VERSION } from '@bluetape/core/contracts';
import type { Database } from '../db/client.js';
import { families, familyMembers, userProfiles, users } from '../db/schema.js';
import type { FamilyRole, FamilyRoleWithOwner } from '../auth/context.js';
import { AppError } from '../lib/errors.js';

export type FamilyRow = typeof families.$inferSelect;
export type MembershipRow = typeof familyMembers.$inferSelect;
export type ProfileRow = typeof userProfiles.$inferSelect;

/**
 * Mirrors the external auth identity into `users` so domain rows have a valid
 * FK target. Clerk owns the identity; this row carries no credentials.
 */
export async function ensureUserRow(
  db: Pick<Database, 'insert'>,
  userId: string,
): Promise<void> {
  await db
    .insert(users)
    .values({ id: userId, createdAt: Date.now() })
    .onConflictDoNothing();
}

/** Loads a profile row, or null when the user has not ensured one yet. */
export async function getProfile(
  db: Database,
  userId: string,
): Promise<ProfileRow | null> {
  const [profile] = await db
    .select()
    .from(userProfiles)
    .where(eq(userProfiles.userId, userId))
    .limit(1);
  return profile ?? null;
}

export async function requireProfile(
  db: Database,
  userId: string,
): Promise<ProfileRow> {
  const profile = await getProfile(db, userId);
  if (!profile) {
    throw new AppError(404, 'not_found', 'Profile not found');
  }
  return profile;
}

export type AiConsent = Pick<ProfileRow, 'aiConsentAt' | 'aiConsentVersion'>;

const allowed = ({ aiConsentAt, aiConsentVersion }: AiConsent, since: number): boolean =>
  aiConsentAt !== null && aiConsentVersion !== null && aiConsentVersion >= since;

/** Whether the person allowed AI on a permission screen that still holds. */
export const allowsAi = (consent: AiConsent): boolean => allowed(consent, TEXT_CONSENT_VERSION);

/** Whether that screen also named their voice. */
export const allowsVoice = (consent: AiConsent): boolean => allowed(consent, AI_CONSENT_VERSION);

/** Call this before any person's text goes to an outside AI provider. */
export function requireAiConsent(profile: AiConsent): void {
  if (!allowsAi(profile)) {
    throw new AppError(403, 'ai_consent_required', 'AI is not allowed for this account');
  }
}

/** Call this before anyone's voice goes to an outside AI provider. */
export function requireVoiceConsent(profile: AiConsent): void {
  if (!allowsVoice(profile)) {
    throw new AppError(403, 'ai_consent_required', 'Voice is not allowed for this account');
  }
}

/** A user's membership in a family, or null if not a member. */
export async function getMembership(
  db: Database,
  familyId: string,
  userId: string,
): Promise<MembershipRow | null> {
  const [membership] = await db
    .select()
    .from(familyMembers)
    .where(
      and(
        eq(familyMembers.familyId, familyId),
        eq(familyMembers.userId, userId),
      ),
    )
    .limit(1);
  return membership ?? null;
}

/**
 * Family-scoped reads must never use a record ID alone. Every by-ID fetch
 * asserts the record's `familyId` against the authorized family and treats a
 * mismatch as 404 so IDs do not leak across households.
 */
export function assertFamily(
  recordFamilyId: string,
  familyId: string,
): void {
  if (recordFamilyId !== familyId) {
    throw new AppError(404, 'not_found', 'Not found');
  }
}

export async function requireFamily(
  db: Database,
  familyId: string,
): Promise<FamilyRow> {
  const [family] = await db
    .select()
    .from(families)
    .where(eq(families.id, familyId))
    .limit(1);
  if (!family) {
    throw new AppError(404, 'not_found', 'Family not found');
  }
  return family;
}

export interface MemberContext {
  userId: string;
  family: FamilyRow;
  membership: MembershipRow;
  role: FamilyRoleWithOwner;
}

/**
 * Requires membership. A non-member (including a user from another family)
 * gets 404, not 403, so family IDs cannot be probed.
 */
export async function requireMember(
  db: Database,
  familyId: string,
  userId: string,
): Promise<MemberContext> {
  const family = await requireFamily(db, familyId);
  const membership = await getMembership(db, familyId, userId);
  if (!membership) {
    throw new AppError(404, 'not_found', 'Family not found');
  }

  return {
    userId,
    family,
    membership,
    role: roleFor(family, membership, userId),
  };
}

/** Work can only be given to someone in the family it belongs to. */
export async function requireAssignee(
  db: Database,
  familyId: string,
  assigneeId: string | null | undefined,
): Promise<void> {
  if (!assigneeId) return;
  if (!(await getMembership(db, familyId, assigneeId))) {
    throw new AppError(400, 'bad_request', 'That person is not in this family');
  }
}

/**
 * Admin-level member: the owner or a member whose stored role is `admin`.
 * Non-members already fail with 404 inside `requireMember`.
 */
export async function requireAdmin(
  db: Database,
  familyId: string,
  userId: string,
): Promise<MemberContext> {
  const context = await requireMember(db, familyId, userId);
  if (context.role !== 'owner' && context.role !== 'admin') {
    throw new AppError(403, 'forbidden', 'Admin access required');
  }
  return context;
}

/** Owner-only actions. The owner always has an admin membership row. */
export async function requireOwner(
  db: Database,
  familyId: string,
  userId: string,
): Promise<MemberContext> {
  const context = await requireMember(db, familyId, userId);
  if (context.role !== 'owner') {
    throw new AppError(403, 'forbidden', 'Only the family owner can perform this action');
  }
  return context;
}

/** The owner may reset anyone else's password; an admin only a plain member's. */
export function canResetPassword(
  caller: FamilyRoleWithOwner,
  target: FamilyRoleWithOwner,
): boolean {
  if (caller === 'owner') return target !== 'owner';
  return caller === 'admin' && target === 'user';
}

export function roleFor(
  family: Pick<FamilyRow, 'ownerUserId'>,
  membership: Pick<MembershipRow, 'role'>,
  userId: string,
): FamilyRoleWithOwner {
  return family.ownerUserId === userId
    ? 'owner'
    : (membership.role as FamilyRole);
}
