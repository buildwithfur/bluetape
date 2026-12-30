import type { FamilyMember } from '@bluetape/core/contracts';
import { describe, expect, it } from 'vitest';
import { couldBe, nameTaken } from './person';

const member = (userId: string, joinedAt: number, rest: Partial<FamilyMember> = {}) =>
  ({
    id: userId,
    familyId: 'family',
    userId,
    role: 'user',
    displayName: userId,
    joinedAt,
    invitedBy: null,
    username: null,
    locale: 'en',
    canResetPassword: false,
    alwaysRings: false,
    canSetAlwaysRings: false,
    canRing: false,
    isOwner: false,
    you: false,
    waiting: false,
    invited: false,
    settled: false,
    ...rest,
  }) satisfies FamilyMember;

const owner = member('Adam', 1, { isOwner: true, role: 'owner' });
const lina = member('Lina', 2, { waiting: true });
const marlina = member('Marlina', 3);

describe('names in a family', () => {
  it('are taken in any letter case and with stray spaces', () => {
    expect(nameTaken([owner, lina], ' LINA ')).toBe(true);
    expect(nameTaken([owner, lina], 'Marlina')).toBe(false);
  });

  it('can be kept by the person who has one', () => {
    expect(nameTaken([owner, lina], 'lina', 'Lina')).toBe(false);
    expect(nameTaken([owner, lina], 'adam', 'Lina')).toBe(true);
  });
});

describe('who a new member could be', () => {
  it('is everyone still waited for', () => {
    const sara = member('Sara', 4, { waiting: true });
    expect(couldBe(marlina, [owner, lina, marlina, sara], 'admin')).toEqual([lina, sara]);
  });

  it('is asked only while there is something to ask, and only of those who run the family', () => {
    const everyone = [owner, lina, marlina];
    expect(couldBe(marlina, everyone, 'user')).toEqual([]);
    expect(couldBe({ ...marlina, settled: true }, everyone, 'owner')).toEqual([]);
    expect(couldBe(lina, everyone, 'owner')).toEqual([]);
    expect(couldBe(owner, everyone, 'admin')).toEqual([]);
  });

  it('leaves out members who were here before anyone was added', () => {
    const early = member('Early', 1.5);
    expect(couldBe(early, [owner, early, lina], 'owner')).toEqual([]);
  });
});
