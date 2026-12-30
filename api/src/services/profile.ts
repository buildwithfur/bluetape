import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { EnsureProfileInput, Profile, UpdateProfileInput } from '@bluetape/core/contracts';
import type { Database } from '../db/client.js';
import { userProfiles } from '../db/schema.js';
import { AppError } from '../lib/errors.js';
import {
  allowsAi,
  ensureUserRow,
  getProfile,
  requireProfile,
  type ProfileRow,
} from './permissions.js';

const DEFAULT_DISPLAY_NAME = 'Member';
const DEFAULT_LOCALE = 'en';
const DEFAULT_TIMEZONE = 'Asia/Singapore';

export function toProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    userId: row.userId,
    displayName: row.displayName,
    locale: row.locale,
    timezone: row.timezone,
    currentFamilyId: row.currentFamilyId,
    autoTranslateEnabled: row.autoTranslateEnabled,
    aiConsent: allowsAi(row),
    aiConsentVersion: row.aiConsentAt === null ? null : row.aiConsentVersion,
    ageConfirmed: row.ageConfirmedAt !== null,
    username: row.username,
    quietHours: row.quietHours,
  };
}

/** The caller's profile, or null before it is made. */
export async function readProfile(db: Database, userId: string): Promise<Profile | null> {
  const row = await getProfile(db, userId);
  return row && toProfile(row);
}

function requireDisplayName(value: string): string {
  const displayName = value.trim();
  if (!displayName) {
    throw new AppError(400, 'bad_request', 'Display name cannot be empty');
  }
  return displayName;
}

/** Creates the profile once; a duplicate is a 409, not an overwrite. */
export async function createProfile(
  db: Database,
  userId: string,
  input: { displayName: string; locale?: string; timezone?: string },
): Promise<Profile> {
  const existing = await getProfile(db, userId);
  if (existing) {
    throw new AppError(409, 'conflict', 'User profile already exists');
  }

  await ensureUserRow(db, userId);

  const [row] = await db
    .insert(userProfiles)
    .values({
      id: randomUUID(),
      userId,
      displayName: requireDisplayName(input.displayName),
      locale: input.locale?.trim() || DEFAULT_LOCALE,
      timezone: input.timezone?.trim() || DEFAULT_TIMEZONE,
      currentFamilyId: null,
      autoTranslateEnabled: false,
      username: null,
    })
    .onConflictDoNothing()
    .returning();

  if (!row) {
    throw new AppError(409, 'conflict', 'User profile already exists');
  }
  return toProfile(row);
}

/**
 * Creates the profile if it is missing and returns the existing one otherwise.
 * Safe to call after every sign-in; currentFamilyId stays null until the user
 * creates or joins a family.
 */
export async function ensureProfile(
  db: Database,
  userId: string,
  input: EnsureProfileInput = {},
): Promise<Profile> {
  const existing = await getProfile(db, userId);
  if (existing) {
    if (!input.ageConfirmed || existing.ageConfirmedAt !== null) return toProfile(existing);
    const [confirmed] = await db
      .update(userProfiles)
      .set({ ageConfirmedAt: Date.now() })
      .where(eq(userProfiles.id, existing.id))
      .returning();
    return toProfile(confirmed);
  }

  await ensureUserRow(db, userId);

  const displayName =
    input.displayName !== undefined
      ? requireDisplayName(input.displayName)
      : DEFAULT_DISPLAY_NAME;

  const [row] = await db
    .insert(userProfiles)
    .values({
      id: randomUUID(),
      userId,
      displayName,
      locale: input.locale?.trim() || DEFAULT_LOCALE,
      timezone: input.timezone?.trim() || DEFAULT_TIMEZONE,
      currentFamilyId: null,
      autoTranslateEnabled: false,
      ageConfirmedAt: input.ageConfirmed ? Date.now() : null,
      username: null,
    })
    .onConflictDoNothing()
    .returning();

  if (row) {
    return toProfile(row);
  }

  // Concurrent ensure: another request won the unique(user_id) insert.
  return toProfile(await requireProfile(db, userId));
}

export async function updateProfile(
  db: Database,
  userId: string,
  input: UpdateProfileInput,
): Promise<Profile> {
  const profile = await requireProfile(db, userId);

  const patch: Partial<typeof userProfiles.$inferInsert> = {};
  if (input.displayName !== undefined) {
    patch.displayName = requireDisplayName(input.displayName);
  }
  if (input.locale !== undefined) {
    patch.locale = input.locale.trim();
  }
  if (input.timezone !== undefined) {
    patch.timezone = input.timezone.trim();
  }

  if (input.quietHours !== undefined) {
    patch.quietHours = input.quietHours;
  }
  if (input.aiConsent !== undefined) {
    const version = input.aiConsent ? (input.aiConsentVersion ?? 1) : null;
    patch.aiConsentVersion = version;
    if (version !== profile.aiConsentVersion || profile.aiConsentAt === null) {
      patch.aiConsentAt = version === null ? null : Date.now();
    }
  }

  if (Object.keys(patch).length === 0) {
    throw new AppError(400, 'bad_request', 'No profile fields to update');
  }

  const [row] = await db
    .update(userProfiles)
    .set(patch)
    .where(eq(userProfiles.id, profile.id))
    .returning();

  return toProfile(row);
}
