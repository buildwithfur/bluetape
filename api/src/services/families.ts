import { randomBytes, randomUUID } from 'node:crypto';
import { and, eq, lt, or, sql } from 'drizzle-orm';
import type {
  AcceptInviteInput,
  AcceptInviteResult,
  FamilyContents,
  FamilyDetail,
  FamilyMember,
  FamilySummary,
  InviteLookup,
  UpdateMemberInput,
} from '@bluetape/core/contracts';
import type { Database } from '../db/client.js';
import {
  families,
  familyMembers,
  files,
  groceryItems,
  pages,
  plannedDishes,
  recipes,
  routines,
  tasks,
  userProfiles,
  users,
} from '../db/schema.js';
import { AppError } from '../lib/errors.js';
import { whoCanRing } from './phones.js';
import { deletePhotos, type PhotoStorage } from './files.js';
import { deleteWaitingPeople, findByLink, invitedMembers, joinAsPerson } from './people.js';
import {
  assertFamily,
  getMembership,
  getProfile,
  requireAdmin,
  requireFamily,
  requireMember,
  requireOwner,
  requireProfile,
  looksAfter,
  roleFor,
  type MemberContext,
  type ProfileRow,
  type FamilyRow,
  type MembershipRow,
} from './permissions.js';

type FamilyTable =
  | typeof tasks
  | typeof routines
  | typeof groceryItems
  | typeof plannedDishes
  | typeof recipes
  | typeof pages;

function generateInviteToken(): string {
  return randomBytes(16).toString('base64url');
}

function requireFamilyName(value: string): string {
  const name = value.trim();
  if (!name) {
    throw new AppError(400, 'bad_request', 'Family name cannot be empty');
  }
  return name;
}

function toSummary(
  family: FamilyRow,
  membership: MembershipRow,
  userId: string,
  currentFamilyId: string | null,
): FamilySummary {
  return {
    id: family.id,
    name: family.name,
    ownerUserId: family.ownerUserId,
    createdAt: family.createdAt,
    role: roleFor(family, membership, userId),
    displayName: membership.displayName,
    current: currentFamilyId === family.id,
  };
}

function toDetail(
  family: FamilyRow,
  membership: MembershipRow,
  userId: string,
  currentFamilyId: string | null,
  ownerLocale: string,
): FamilyDetail {
  const role = roleFor(family, membership, userId);
  return {
    ...toSummary(family, membership, userId, currentFamilyId),
    // An invite token is a bearer capability: only owner/admin receive it.
    inviteToken: role === 'user' ? null : family.inviteToken,
    ownerLocale,
  };
}

async function ownerLocale(db: Database, ownerUserId: string): Promise<string> {
  const profile = await getProfile(db, ownerUserId);
  return profile?.locale ?? 'en';
}

async function loadFamilyByToken(
  db: Database,
  token: string,
): Promise<FamilyRow> {
  const [family] = await db
    .select()
    .from(families)
    .where(eq(families.inviteToken, token))
    .limit(1);
  if (!family) {
    throw new AppError(404, 'not_found', 'Invite link is invalid or expired');
  }
  return family;
}

export async function loadMembership(
  db: Database,
  familyId: string,
  userId: string,
): Promise<MembershipRow> {
  const membership = await getMembership(db, familyId, userId);
  if (!membership) {
    throw new AppError(404, 'not_found', 'User is not a member of this family');
  }
  assertFamily(membership.familyId, familyId);
  return membership;
}

/** Families the user belongs to, with the role they hold in each. */
export async function listMine(
  db: Database,
  userId: string,
): Promise<FamilySummary[]> {
  const profile = await getProfile(db, userId);
  const rows = await db
    .select({ family: families, membership: familyMembers })
    .from(familyMembers)
    .innerJoin(families, eq(familyMembers.familyId, families.id))
    .where(eq(familyMembers.userId, userId))
    .orderBy(familyMembers.joinedAt);

  return rows.map(({ family, membership }) =>
    toSummary(family, membership, userId, profile?.currentFamilyId ?? null),
  );
}

export async function getFamily(
  db: Database,
  familyId: string,
  userId: string,
): Promise<FamilyDetail> {
  const { family, membership } = await requireMember(db, familyId, userId);
  const profile = await getProfile(db, userId);
  return toDetail(
    family,
    membership,
    userId,
    profile?.currentFamilyId ?? null,
    await ownerLocale(db, family.ownerUserId),
  );
}

export async function getByInviteToken(
  db: Database,
  token: string,
  userId?: string,
): Promise<InviteLookup> {
  const person = await findByLink(db, token);
  const family = person?.waiting
    ? await requireFamily(db, person.familyId)
    : await loadFamilyByToken(db, token);
  const membership = userId
    ? await getMembership(db, family.id, userId)
    : null;
  return {
    familyId: family.id,
    name: family.name,
    isMember: membership !== null,
    displayName: person?.displayName ?? null,
    place: person
      ? await db.$count(
          familyMembers,
          and(
            eq(familyMembers.familyId, family.id),
            or(
              lt(familyMembers.joinedAt, person.joinedAt),
              and(eq(familyMembers.joinedAt, person.joinedAt), lt(familyMembers.id, person.id)),
            ),
          ),
        )
      : null,
  };
}

/**
 * Creates the family, the owner's admin membership, and points the owner's
 * `currentFamilyId` at it in one transaction.
 */
export async function createFamily(
  db: Database,
  userId: string,
  input: { name: string },
): Promise<FamilyDetail> {
  const profile = await requireProfile(db, userId);
  const name = requireFamilyName(input.name);
  const familyId = randomUUID();
  const inviteToken = generateInviteToken();
  const now = Date.now();

  const { family, membership } = await db.transaction(async (tx) => {
    const [createdFamily] = await tx
      .insert(families)
      .values({
        id: familyId,
        name,
        ownerUserId: userId,
        inviteToken,
        createdAt: now,
      })
      .returning();

    const [createdMembership] = await tx
      .insert(familyMembers)
      .values({
        id: randomUUID(),
        familyId,
        userId,
        role: 'admin',
        displayName: profile.displayName,
        joinedAt: now,
        invitedBy: null,
      })
      .returning();

    await tx
      .update(userProfiles)
      .set({ currentFamilyId: familyId })
      .where(eq(userProfiles.userId, userId));

    return { family: createdFamily, membership: createdMembership };
  });

  return toDetail(family, membership, userId, familyId, profile.locale);
}

export async function renameFamily(
  db: Database,
  familyId: string,
  userId: string,
  input: { name: string },
): Promise<FamilyDetail> {
  await requireOwner(db, familyId, userId);
  const name = requireFamilyName(input.name);
  await db.update(families).set({ name }).where(eq(families.id, familyId));
  return getFamily(db, familyId, userId);
}

/** How much a family holds, for the person about to delete it. */
export async function countContents(
  db: Pick<Database, '$count'>,
  familyId: string,
): Promise<FamilyContents> {
  const count = (table: FamilyTable) => db.$count(table, eq(table.familyId, familyId));
  const [once, repeating, shopping, dishes, saved, notes] = await Promise.all(
    [tasks, routines, groceryItems, plannedDishes, recipes, pages].map(count),
  );
  return { tasks: once! + repeating!, shopping: shopping!, meals: dishes! + saved!, notes: notes! };
}

export async function getFamilyContents(
  db: Database,
  familyId: string,
  userId: string,
): Promise<FamilyContents> {
  await requireOwner(db, familyId, userId);
  return countContents(db, familyId);
}

/**
 * Deletes a family inside a transaction; every family-scoped table cascades
 * from the FK. Gives back its photo keys, to delete once the transaction holds.
 */
export async function deleteFamilyRows(
  tx: Pick<Database, 'select' | 'update' | 'delete'>,
  familyId: string,
): Promise<string[]> {
  const photos = await tx
    .select({ key: files.key })
    .from(files)
    .where(eq(files.familyId, familyId));
  await showAnotherFamily(tx, familyId);
  await deleteWaitingPeople(tx, familyId);
  await tx.delete(families).where(eq(families.id, familyId));
  return photos.map((photo) => photo.key);
}

export async function removeFamily(
  db: Database,
  storage: PhotoStorage | undefined,
  familyId: string,
  userId: string,
): Promise<void> {
  await requireOwner(db, familyId, userId);
  const photoKeys = await db.transaction((tx) => deleteFamilyRows(tx, familyId));
  await deletePhotos(storage, photoKeys);
}

export async function setCurrentFamily(
  db: Database,
  familyId: string,
  userId: string,
): Promise<FamilyDetail> {
  await requireMember(db, familyId, userId);
  await requireProfile(db, userId);
  await db
    .update(userProfiles)
    .set({ currentFamilyId: familyId })
    .where(eq(userProfiles.userId, userId));
  return getFamily(db, familyId, userId);
}

export async function regenerateInviteToken(
  db: Database,
  familyId: string,
  userId: string,
): Promise<{ inviteToken: string }> {
  await requireOwner(db, familyId, userId);
  const inviteToken = generateInviteToken();
  await db
    .update(families)
    .set({ inviteToken })
    .where(eq(families.id, familyId));
  return { inviteToken };
}

/**
 * Joins by the family's invite token, or by a waiting person's own, which also
 * gives their place. Idempotent: an existing member only gets their
 * `currentFamilyId` pointed at the family; no role is ever self-assigned.
 */
export async function acceptInvite(
  db: Database,
  userId: string,
  token: string,
  input: AcceptInviteInput = {},
): Promise<AcceptInviteResult> {
  const person = await findByLink(db, token);
  const family = person
    ? await requireFamily(db, person.familyId)
    : await loadFamilyByToken(db, token);
  const profile = await requireProfile(db, userId);
  const joined = person && (await joinAsPerson(db, person, userId, input.displayName));
  const existing = joined ?? (await getMembership(db, family.id, userId));

  if (existing) {
    await db
      .update(userProfiles)
      .set({ currentFamilyId: family.id })
      .where(eq(userProfiles.userId, userId));
    return {
      familyId: family.id,
      alreadyMember: !joined,
      role: roleFor(family, existing, userId),
    };
  }

  const displayName = input.displayName?.trim() || profile.displayName;
  const joinedAt = Date.now();

  const inserted = await db.transaction(async (tx) => {
    const [membership] = await tx
      .insert(familyMembers)
      .values({
        id: randomUUID(),
        familyId: family.id,
        userId,
        role: 'user',
        displayName,
        joinedAt,
        invitedBy: family.ownerUserId,
      })
      .onConflictDoNothing()
      .returning();

    await tx
      .update(userProfiles)
      .set({ currentFamilyId: family.id })
      .where(eq(userProfiles.userId, userId));

    return membership;
  });

  if (inserted) {
    return {
      familyId: family.id,
      alreadyMember: false,
      role: 'user',
    };
  }

  // Concurrent accept: another request won the unique(family_id, user_id).
  return {
    familyId: family.id,
    alreadyMember: true,
    role: 'user',
  };
}

/** Opens another of a person's families, or none, in place of one they are out of. */
async function showAnotherFamily(
  tx: Pick<Database, 'update'>,
  familyId: string,
  userId?: string,
): Promise<void> {
  await tx
    .update(userProfiles)
    .set({
      currentFamilyId: sql`(
        select ${familyMembers.familyId} from ${familyMembers}
        where ${familyMembers.userId} = ${userProfiles.userId}
          and ${familyMembers.familyId} <> ${familyId}
        order by ${familyMembers.joinedAt} limit 1
      )`,
    })
    .where(
      and(
        eq(userProfiles.currentFamilyId, familyId),
        userId ? eq(userProfiles.userId, userId) : undefined,
      ),
    );
}

/** Hands a departing member's tasks and routines back to anyone. */
async function releaseWork(
  tx: Pick<Database, 'update'>,
  familyId: string,
  userId: string,
): Promise<void> {
  for (const table of [tasks, routines]) {
    await tx
      .update(table)
      .set({ assigneeId: null })
      .where(and(eq(table.familyId, familyId), eq(table.assigneeId, userId)));
  }
}

/** A non-owner member leaves, and their active family is cleared if needed. */
export async function leaveFamily(
  db: Database,
  familyId: string,
  userId: string,
): Promise<void> {
  const context = await requireMember(db, familyId, userId);
  if (context.role === 'owner') {
    throw new AppError(
      409,
      'conflict',
      'Owner cannot leave; delete the family instead',
    );
  }

  await db.transaction(async (tx) => {
    await tx
      .delete(familyMembers)
      .where(
        and(
          eq(familyMembers.familyId, familyId),
          eq(familyMembers.userId, userId),
        ),
      );
    await releaseWork(tx, familyId, userId);
    await showAnotherFamily(tx, familyId, userId);
  });
}

export async function listMembers(
  db: Database,
  familyId: string,
  userId: string,
): Promise<FamilyMember[]> {
  const caller = await requireMember(db, familyId, userId);

  const rows = await db
    .select({ membership: familyMembers, profile: userProfiles })
    .from(familyMembers)
    .leftJoin(userProfiles, eq(userProfiles.userId, familyMembers.userId))
    .where(eq(familyMembers.familyId, familyId));
  const invited = await invitedMembers(db, familyId);
  const ringing = await whoCanRing(db, rows.map(({ membership }) => membership.userId));

  return rows
    .map(({ membership, profile }) =>
      toMember(
        caller,
        membership,
        profile,
        ringing.has(membership.userId),
        invited.has(membership.id),
      ),
    )
    .sort((a, b) =>
      a.isOwner === b.isOwner ? a.joinedAt - b.joinedAt : a.isOwner ? -1 : 1,
    );
}

export function toMember(
  { family, userId, role: callerRole }: MemberContext,
  membership: MembershipRow,
  profile: ProfileRow | null,
  canRing: boolean,
  hasLink = false,
): FamilyMember {
  const role = roleFor(family, membership, membership.userId);
  const isOwner = role === 'owner';
  return {
    id: membership.id,
    familyId: membership.familyId,
    userId: membership.userId,
    role,
    displayName: membership.displayName,
    joinedAt: membership.joinedAt,
    invitedBy: membership.invitedBy,
    username: profile?.username ?? null,
    locale: profile?.locale ?? 'en',
    canResetPassword:
      profile?.loginFamilyId === family.id && looksAfter(callerRole, role),
    alwaysRings: membership.alwaysRings,
    canSetAlwaysRings: membership.userId !== userId && looksAfter(callerRole, role),
    canRing,
    isOwner,
    you: membership.userId === userId,
    waiting: membership.waiting,
    invited: membership.waiting && hasLink,
    settled: membership.settled,
  };
}

/** The owner sets roles. Who always rings is up to whoever looks after them. */
export async function updateMember(
  db: Database,
  familyId: string,
  callerUserId: string,
  targetUserId: string,
  { role, alwaysRings }: UpdateMemberInput,
): Promise<FamilyMember> {
  const caller =
    role === undefined
      ? await requireAdmin(db, familyId, callerUserId)
      : await requireOwner(db, familyId, callerUserId);
  if (role !== undefined && caller.family.ownerUserId === targetUserId) {
    throw new AppError(409, 'conflict', "Cannot change the owner's role");
  }

  const membership = await loadMembership(db, familyId, targetUserId);
  if (membership.waiting) {
    throw new AppError(409, 'conflict', "That person hasn't joined");
  }
  const targetRole = roleFor(caller.family, membership, targetUserId);
  if (alwaysRings !== undefined && !looksAfter(caller.role, targetRole)) {
    throw new AppError(403, 'forbidden', "Not allowed to change this person's alarms");
  }

  const [updated] = await db
    .update(familyMembers)
    .set({ role, alwaysRings })
    .where(eq(familyMembers.id, membership.id))
    .returning();
  const canRing = (await whoCanRing(db, [targetUserId])).has(targetUserId);
  return toMember(caller, updated, await getProfile(db, targetUserId), canRing);
}

export async function removeMember(
  db: Database,
  familyId: string,
  callerUserId: string,
  targetUserId: string,
): Promise<void> {
  const { family } = await requireAdmin(db, familyId, callerUserId);
  const membership = await loadMembership(db, familyId, targetUserId);
  if (membership.waiting) {
    // Whoever may add people may take them off again. Their work goes to nobody.
    await db.delete(users).where(eq(users.id, targetUserId));
    return;
  }
  await requireOwner(db, familyId, callerUserId);
  if (family.ownerUserId === targetUserId) {
    throw new AppError(409, 'conflict', 'Cannot remove the family owner');
  }

  await db.transaction(async (tx) => {
    await tx.delete(familyMembers).where(eq(familyMembers.id, membership.id));
    await releaseWork(tx, familyId, targetUserId);
    await showAnotherFamily(tx, familyId, targetUserId);
  });
}
