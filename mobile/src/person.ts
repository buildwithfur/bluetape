import type { FamilyMember, FamilyRole } from '@bluetape/core/contracts';

const sameName = (name: string) => name.normalize('NFC').trim().toLowerCase();

/** Whether someone in the family goes by this name. `except` is whose name it already is. */
export const nameTaken = (members: FamilyMember[], name: string, except?: string): boolean =>
  members.some(
    (member) => member.userId !== except && sameName(member.displayName) === sameName(name),
  );

/**
 * The people a new member may turn out to be: whoever was being waited for when
 * they came by the family's own link. Empty once it has been answered.
 */
export function couldBe(
  member: FamilyMember,
  members: FamilyMember[],
  role: FamilyRole | 'owner',
): FamilyMember[] {
  if (role === 'user' || member.waiting || member.isOwner || member.settled) return [];
  const waiting = members.filter((other) => other.waiting);
  return waiting.some((other) => other.joinedAt < member.joinedAt) ? waiting : [];
}
