import { z } from 'zod';
import {
  familyRoleSchema,
  familyRoleWithOwnerSchema,
  idSchema,
  unixMsSchema,
} from './common.js';

/**
 * Family, membership, and invite contracts. The API and both clients share
 * these shapes; roles are always derived per family (`owner` is never stored
 * as a `family_members.role`).
 */

export const familySummarySchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  ownerUserId: idSchema,
  createdAt: unixMsSchema,
  role: familyRoleWithOwnerSchema,
  displayName: z.string().min(1),
  current: z.boolean(),
});

/** A family as seen by one of its members. */
export type FamilySummary = z.infer<typeof familySummarySchema>;

export const familyDetailSchema = familySummarySchema.extend({
  /**
   * Bearer capability for invites. Only owners and admins receive it; plain
   * members always see `null`.
   */
  inviteToken: z.string().nullable(),
  /** The owner's profile locale, used as the family's implicit base language. */
  ownerLocale: z.string(),
});

export type FamilyDetail = z.infer<typeof familyDetailSchema>;

export const familyMemberSchema = z.object({
  id: idSchema,
  familyId: idSchema,
  userId: idSchema,
  role: familyRoleWithOwnerSchema,
  displayName: z.string().min(1),
  joinedAt: unixMsSchema,
  invitedBy: idSchema.nullable(),
  username: z.string().nullable(),
  /** The language they read in. */
  locale: z.string(),
  /** Whether the caller may give this person a new password. */
  canResetPassword: z.boolean(),
  /** Their quiet hours don't count, and alarms ring again until done. */
  alwaysRings: z.boolean(),
  /** Whether the caller may change `alwaysRings`. */
  canSetAlwaysRings: z.boolean(),
  /** Whether a phone of theirs may ring. */
  canRing: z.boolean(),
  isOwner: z.boolean(),
  you: z.boolean(),
  /** Added by name and not here yet: can be given work, but cannot sign in. */
  waiting: z.boolean(),
  /** A waiting person who has been sent a link. */
  invited: z.boolean(),
  /** Known to be none of the people waiting. */
  settled: z.boolean(),
});

export type FamilyMember = z.infer<typeof familyMemberSchema>;

export const inviteLookupSchema = z.object({
  familyId: idSchema,
  name: z.string().min(1),
  isMember: z.boolean(),
  /** The name the family gave this person; null for the family's own link. */
  displayName: z.string().nullable(),
  /** Where they stand in the family, which gives them their colour. */
  place: z.number().int().nullable(),
});

export type InviteLookup = z.infer<typeof inviteLookupSchema>;

export const inviteTokenResponseSchema = z.object({
  inviteToken: z.string().min(1),
});

export type InviteTokenResponse = z.infer<typeof inviteTokenResponseSchema>;

export const acceptInviteResultSchema = z.object({
  familyId: idSchema,
  alreadyMember: z.boolean(),
  role: familyRoleWithOwnerSchema,
});

export type AcceptInviteResult = z.infer<typeof acceptInviteResultSchema>;

/** Why a name was refused, in the error's `details.reason`. */
export type NameRefusal = 'nameTaken';

// ─── Request bodies ─────────────────────────────────────────────────

const familyNameSchema = z.string().trim().min(1).max(100);

export const createFamilySchema = z.object({
  name: familyNameSchema,
});

export type CreateFamilyInput = z.infer<typeof createFamilySchema>;

export const renameFamilySchema = createFamilySchema;

export type RenameFamilyInput = z.infer<typeof renameFamilySchema>;

export const updateMemberSchema = z
  .object({
    role: familyRoleSchema.optional(),
    alwaysRings: z.boolean().optional(),
  })
  .refine(
    ({ role, alwaysRings }) => role !== undefined || alwaysRings !== undefined,
    'At least one field is required',
  );

export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;

export const acceptInviteSchema = z.object({
  displayName: z.string().trim().min(1).max(100).optional(),
});

export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>;

const personNameSchema = z.string().trim().min(1).max(100);

export const addPersonSchema = z.object({
  /** Made once per person, so sending it again gives the same person. */
  requestId: z.uuid(),
  displayName: personNameSchema,
});

export type AddPersonInput = z.infer<typeof addPersonSchema>;

export const renamePersonSchema = z.object({ displayName: personNameSchema });

export type RenamePersonInput = z.infer<typeof renamePersonSchema>;

export const personInviteSchema = z.object({
  /** Stops the links this person was sent before. */
  replace: z.boolean().default(false),
});

/** The member turns out to be this waiting person. */
export const mergePersonSchema = z.object({ waitingUserId: idSchema });

/** How much goes when a family is deleted. */
export const familyContentsSchema = z.object({
  /** One-off and repeating. */
  tasks: z.number().int(),
  shopping: z.number().int(),
  /** Planned dishes and recipes. */
  meals: z.number().int(),
  /** Notes and house rules. */
  notes: z.number().int(),
});

export type FamilyContents = z.infer<typeof familyContentsSchema>;

export const accountDeletionPreviewSchema = z.object({
  /** The caller's open work in families that go on without them. */
  tasks: z.number().int(),
  ownedFamilies: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      /** Who takes the family over; null when it is deleted with the account. */
      newOwner: z.string().nullable(),
      /** What goes with the family; null when it lives on. */
      contents: familyContentsSchema.nullable(),
    }),
  ),
});

/** What deleting the caller's account does to the families they own. */
export type AccountDeletionPreview = z.infer<typeof accountDeletionPreviewSchema>;
