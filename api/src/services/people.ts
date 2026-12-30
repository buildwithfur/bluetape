import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import type { AddPersonInput, FamilyMember, NameRefusal } from '@bluetape/core/contracts';
import type { Database } from '../db/client.js';
import { families, familyMembers, personInvites, routines, tasks, users } from '../db/schema.js';
import { AppError } from '../lib/errors.js';
import { loadMembership, toMember } from './families.js';
import {
  ensureUserRow,
  getMembership,
  getProfile,
  requireAdmin,
  type MemberContext,
  type MembershipRow,
} from './permissions.js';
import { whoCanRing } from './phones.js';

/**
 * People a family has added by name who haven't joined. Each is a member with
 * a `users` row nobody can sign in as, so work is given to them like to anyone
 * else. Joining hands their place to the person's own account.
 */

export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/** Nobody joins, is added or is renamed in a family while it is locked. */
export async function lockFamily(tx: Transaction, familyId: string): Promise<void> {
  await tx
    .select({ id: families.id })
    .from(families)
    .where(eq(families.id, familyId))
    .for('update');
}

const sameName = (name: string) => name.normalize('NFC').trim().toLowerCase();

/** Two people with one name can't be told apart. `except` is whose name it already is. */
export async function requireFreeName(
  db: Pick<Database, 'select'>,
  familyId: string,
  name: string,
  except?: string,
): Promise<void> {
  const members = await db
    .select({ userId: familyMembers.userId, name: familyMembers.displayName })
    .from(familyMembers)
    .where(eq(familyMembers.familyId, familyId));
  if (members.some((other) => other.userId !== except && sameName(other.name) === sameName(name))) {
    const reason: NameRefusal = 'nameTaken';
    throw new AppError(409, 'conflict', 'Someone in the family has that name', { reason });
  }
}

export async function loadWaiting(
  db: Database,
  familyId: string,
  userId: string,
): Promise<MembershipRow> {
  const person = await loadMembership(db, familyId, userId);
  if (!person.waiting) throw new AppError(409, 'conflict', 'That person has joined');
  return person;
}

/** Sending the same request again gives the same person. */
export async function addPerson(
  db: Database,
  familyId: string,
  callerUserId: string,
  { requestId, displayName }: AddPersonInput,
): Promise<FamilyMember> {
  const caller = await requireAdmin(db, familyId, callerUserId);
  // Tied to the family, so a request can never reach a person of another one.
  const userId = `waiting_${createHash('sha256').update(`${familyId}:${requestId}`).digest('hex').slice(0, 32)}`;

  return db.transaction(async (tx) => {
    await lockFamily(tx, familyId);
    const [before] = await tx
      .select()
      .from(familyMembers)
      .where(and(eq(familyMembers.familyId, familyId), eq(familyMembers.userId, userId)));
    if (before) return toMember(caller, before, null, false);

    await requireFreeName(tx, familyId, displayName);
    await ensureUserRow(tx, userId);
    const [added] = await tx
      .insert(familyMembers)
      .values({
        id: randomUUID(),
        familyId,
        userId,
        role: 'user',
        displayName,
        joinedAt: Date.now(),
        invitedBy: callerUserId,
        waiting: true,
      })
      .returning();
    return toMember(caller, added!, null, false);
  });
}

export async function renamePerson(
  db: Database,
  familyId: string,
  callerUserId: string,
  userId: string,
  displayName: string,
): Promise<FamilyMember> {
  const caller = await requireAdmin(db, familyId, callerUserId);
  const person = await loadWaiting(db, familyId, userId);
  return db.transaction(async (tx) => {
    await lockFamily(tx, familyId);
    await requireFreeName(tx, familyId, displayName, userId);
    const [renamed] = await tx
      .update(familyMembers)
      .set({ displayName })
      .where(and(eq(familyMembers.id, person.id), eq(familyMembers.waiting, true)))
      .returning();
    if (!renamed) throw new AppError(409, 'conflict', 'That person has joined');
    const invited = (await invitedMembers(tx, familyId)).has(person.id);
    return toMember(caller, renamed, null, false, invited);
  });
}

// ─── Links ──────────────────────────────────────────────────────────

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** The members of a family who have a link of their own. */
export async function invitedMembers(
  db: Pick<Database, 'selectDistinct'>,
  familyId: string,
): Promise<Set<string>> {
  const rows = await db
    .selectDistinct({ memberId: personInvites.memberId })
    .from(personInvites)
    .where(eq(personInvites.familyId, familyId));
  return new Set(rows.map(({ memberId }) => memberId));
}

export async function invitePerson(
  db: Database,
  familyId: string,
  callerUserId: string,
  userId: string,
  replace: boolean,
): Promise<{ inviteToken: string }> {
  await requireAdmin(db, familyId, callerUserId);
  const person = await loadWaiting(db, familyId, userId);
  const inviteToken = randomBytes(16).toString('base64url');
  await db.transaction(async (tx) => {
    if (replace) await tx.delete(personInvites).where(eq(personInvites.memberId, person.id));
    await tx.insert(personInvites).values({
      tokenHash: hashToken(inviteToken),
      familyId,
      memberId: person.id,
      createdAt: Date.now(),
    });
  });
  return { inviteToken };
}

/** Whose link this is. They may have joined since: a link works once. */
export async function findByLink(db: Database, token: string): Promise<MembershipRow | null> {
  const [found] = await db
    .select({ member: familyMembers })
    .from(personInvites)
    .innerJoin(familyMembers, eq(familyMembers.id, personInvites.memberId))
    .where(eq(personInvites.tokenHash, hashToken(token)))
    .limit(1);
  return found?.member ?? null;
}

// ─── Taking a place ─────────────────────────────────────────────────

/**
 * Hands a waiting person's place to an account: the work, the colour (which
 * goes by `joinedAt`) and the name. Null when nobody waits there any more. The
 * family must be locked.
 */
export async function takePlace(
  tx: Transaction,
  familyId: string,
  waitingUserId: string,
  userId: string,
  displayName?: string,
): Promise<MembershipRow | null> {
  const inFamily = (id: string) =>
    and(eq(familyMembers.familyId, familyId), eq(familyMembers.userId, id));
  const [place] = await tx
    .select()
    .from(familyMembers)
    .where(and(inFamily(waitingUserId), eq(familyMembers.waiting, true)));
  if (!place) return null;

  for (const table of [tasks, routines]) {
    await tx
      .update(table)
      .set({ assigneeId: userId })
      .where(and(eq(table.familyId, familyId), eq(table.assigneeId, waitingUserId)));
  }

  const theirs = {
    displayName: displayName ?? place.displayName,
    joinedAt: place.joinedAt,
    settled: true,
  };
  const [already] = await tx
    .update(familyMembers)
    .set(theirs)
    .where(inFamily(userId))
    .returning();
  // Someone new takes over the row itself, which their used link still points at.
  const [moved] = already
    ? [already]
    : await tx
        .update(familyMembers)
        .set({ ...theirs, userId, waiting: false })
        .where(eq(familyMembers.id, place.id))
        .returning();
  await tx.delete(users).where(eq(users.id, waitingUserId));
  return moved!;
}

async function requireJoined(
  db: Database,
  { family }: MemberContext,
  userId: string,
): Promise<MembershipRow> {
  const member = await loadMembership(db, family.id, userId);
  if (member.waiting) throw new AppError(409, 'conflict', "That person hasn't joined");
  return member;
}

/** The member who came by the family's own link is someone the family was waiting for. */
/** Someone who is here, as the family sees them. */
async function joined(
  db: Database,
  caller: MemberContext,
  member: MembershipRow,
): Promise<FamilyMember> {
  const { userId } = member;
  const canRing = (await whoCanRing(db, [userId])).has(userId);
  return toMember(caller, member, await getProfile(db, userId), canRing);
}

export async function mergePerson(
  db: Database,
  familyId: string,
  callerUserId: string,
  userId: string,
  waitingUserId: string,
): Promise<FamilyMember> {
  const caller = await requireAdmin(db, familyId, callerUserId);
  await requireJoined(db, caller, userId);
  await loadWaiting(db, familyId, waitingUserId);
  const merged = await db.transaction(async (tx) => {
    await lockFamily(tx, familyId);
    const [still] = await tx
      .select({ id: familyMembers.id })
      .from(familyMembers)
      .where(and(eq(familyMembers.familyId, familyId), eq(familyMembers.userId, userId)));
    return still ? takePlace(tx, familyId, waitingUserId, userId) : null;
  });
  if (!merged) throw new AppError(409, 'conflict', 'One of them is no longer there');
  return joined(db, caller, merged);
}

/** The member is nobody the family was waiting for, so it isn't asked again. */
export async function settleMember(
  db: Database,
  familyId: string,
  callerUserId: string,
  userId: string,
): Promise<FamilyMember> {
  const caller = await requireAdmin(db, familyId, callerUserId);
  const member = await requireJoined(db, caller, userId);
  await db.update(familyMembers).set({ settled: true }).where(eq(familyMembers.id, member.id));
  return joined(db, caller, { ...member, settled: true });
}

/** Takes the made-up accounts of a family's waiting people with it. */
export async function deleteWaitingPeople(
  tx: Pick<Database, 'select' | 'delete'>,
  familyId: string,
): Promise<void> {
  await tx.delete(users).where(
    inArray(
      users.id,
      tx
        .select({ userId: familyMembers.userId })
        .from(familyMembers)
        .where(and(eq(familyMembers.familyId, familyId), eq(familyMembers.waiting, true))),
    ),
  );
}

/** Joins by a person's own link. */
export async function joinAsPerson(
  db: Database,
  place: MembershipRow,
  userId: string,
  displayName: string | undefined,
): Promise<MembershipRow | null> {
  const member = await getMembership(db, place.familyId, userId);
  // Someone already here, such as whoever made the link and is trying it, keeps
  // their own place and leaves the link working.
  if (member) return null;
  const joined = await db.transaction(async (tx) => {
    await lockFamily(tx, place.familyId);
    return place.waiting
      ? takePlace(tx, place.familyId, place.userId, userId, displayName)
      : null;
  });
  if (!joined) throw new AppError(404, 'not_found', 'Invite link is invalid or expired');
  return joined;
}
