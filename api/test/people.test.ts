import { randomUUID } from 'node:crypto';
import { MIN_LOGIN_AGE, type FamilyMember } from '@bluetape/core/contracts';
import { eq, like } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { NewLogin } from '../src/auth/clerkAdmin.js';
import {
  families,
  familyMembers,
  personInvites,
  routines,
  tasks,
  userProfiles,
  users,
} from '../src/db/schema.js';
import { deleteUserAccount, previewAccountDeletion } from '../src/services/users.js';
import { createTestAuthProvider, TEST_USER_HEADER } from './helpers/auth.js';
import { createTestDatabase, type TestDatabase } from './helpers/db.js';
import { seedFamily, type FamilySetup } from './helpers/domain.js';

let testDb: TestDatabase;
let app: ReturnType<typeof createApp>;
let family: FamilySetup;
let logins: Map<string, NewLogin>;

const request = (method: string, path: string, userId?: string, body?: unknown) =>
  app.request(`/api/v1/${path}`, {
    method,
    headers: { ...(userId && { [TEST_USER_HEADER]: userId }), 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
const send = (method: string, path: string, userId: string, body?: unknown) =>
  request(method, `families/${family.familyId}/${path}`, userId, body);

const add = async (displayName = 'Lina', requestId = randomUUID()) =>
  (await (
    await send('POST', 'people', family.ownerId, { requestId, displayName })
  ).json()) as FamilyMember;
const invite = async (userId: string, replace = false) =>
  (
    (await (
      await send('POST', `people/${userId}/invite`, family.ownerId, { replace })
    ).json()) as { inviteToken: string }
  ).inviteToken;
const members = async (userId = family.ownerId) =>
  (await (await send('GET', 'members', userId)).json()) as FamilyMember[];
const named = async (name: string) =>
  (await members()).filter((member) => member.displayName === name);

/** Somebody signed in who is in no family yet. */
async function newcomer(userId = 'user_new'): Promise<string> {
  await request('POST', 'profile/ensure', userId, { displayName: 'Marlina', ageConfirmed: true });
  return userId;
}
const accept = (token: string, userId: string, body: object = {}) =>
  request('POST', `invites/${token}/accept`, userId, body);

/** One task and one routine for a person. */
async function giveWork(assigneeId: string) {
  await testDb.db.insert(tasks).values({
    id: randomUUID(),
    familyId: family.familyId,
    title: 'Iron shirts',
    status: 'pending',
    assigneeId,
    createdAt: 1,
  });
  await testDb.db.insert(routines).values({
    id: randomUUID(),
    familyId: family.familyId,
    title: 'Cook dinner',
    frequency: 'daily',
    assigneeId,
  });
}
const assignees = async () => [
  ...(await testDb.db.select({ id: tasks.assigneeId }).from(tasks)),
  ...(await testDb.db.select({ id: routines.assigneeId }).from(routines)),
].map(({ id }) => id);
const waitingAccounts = () =>
  testDb.db.$count(users, like(users.id, 'waiting_%'));

beforeAll(async () => {
  testDb = await createTestDatabase();
});
afterAll(() => testDb.close());
beforeEach(async () => {
  await testDb.reset();
  logins = new Map();
  app = createApp({
    checkDb: async () => {},
    db: testDb.db,
    authProvider: createTestAuthProvider(),
    clerkLogins: {
      async createLogin(login) {
        logins.set(login.key, login);
        return `user_${login.username}`;
      },
      hasOnlyPassword: async () => true,
      resetPassword: async () => {},
    },
  });
  family = await seedFamily(testDb.db);
});

describe('adding a person by name', () => {
  it('makes a plain member who has not joined and can be given work', async () => {
    const lina = await add();
    expect(lina).toMatchObject({ displayName: 'Lina', role: 'user', waiting: true, invited: false });
    const response = await request('POST', 'tasks', family.ownerId, {
      title: 'Iron shirts',
      assigneeId: lina.userId,
    });
    expect(response.status).toBe(201);
  });

  it('gives the same person when the request is sent again', async () => {
    const id = randomUUID();
    const [first, second] = await Promise.all([add('Lina', id), add('Lina', id)]);
    expect(first.userId).toBe(second.userId);
    expect(await named('Lina')).toHaveLength(1);
  });

  it('refuses a name the family has, whatever its letter case', async () => {
    await add('Lina');
    for (const displayName of ['lina', ' LINA ', family.memberId.toUpperCase()]) {
      const response = await send('POST', 'people', family.ownerId, {
        requestId: randomUUID(),
        displayName,
      });
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ error: { details: { reason: 'nameTaken' } } });
    }
  });

  it('is for owners and admins of that family', async () => {
    const body = () => ({ requestId: randomUUID(), displayName: 'Lina' });
    expect((await send('POST', 'people', family.adminId, body())).status).toBe(201);
    expect((await send('POST', 'people', family.memberId, body())).status).toBe(403);
    expect((await send('POST', 'people', family.outsiderId, body())).status).toBe(404);
  });

  it('renames, but not to a name that is taken', async () => {
    const lina = await add();
    const rename = (displayName: string) =>
      send('PATCH', `people/${lina.userId}`, family.adminId, { displayName });
    expect((await rename('LINA')).status).toBe(200);
    expect((await rename(family.memberId)).status).toBe(409);
    expect((await named('LINA'))[0]!.userId).toBe(lina.userId);
  });

  it('keeps their role, and does not rename someone who has joined', async () => {
    const lina = await add();
    expect(
      (await send('PATCH', `members/${lina.userId}`, family.ownerId, { role: 'admin' })).status,
    ).toBe(409);
    expect(
      (await send('PATCH', `people/${family.memberId}`, family.ownerId, { displayName: 'X' }))
        .status,
    ).toBe(409);
  });

  it('lets an admin remove them, leaving their work to nobody', async () => {
    const lina = await add();
    await giveWork(lina.userId);
    expect((await send('DELETE', `members/${lina.userId}`, family.memberId)).status).toBe(403);
    expect((await send('DELETE', `members/${lina.userId}`, family.adminId)).status).toBe(204);
    expect(await assignees()).toEqual([null, null]);
    expect(await waitingAccounts()).toBe(0);
    expect((await send('DELETE', `members/${family.memberId}`, family.adminId)).status).toBe(403);
  });
});

describe("a person's own link", () => {
  it('gives the place, work and colour to whoever joins with it', async () => {
    const lina = await add();
    await giveWork(lina.userId);
    const token = await invite(lina.userId);
    expect((await named('Lina'))[0]).toMatchObject({ invited: true });

    const lookup = await (await request('GET', `invites/${token}`)).json();
    expect(lookup).toMatchObject({ name: 'Household A', displayName: 'Lina', place: 3 });

    const userId = await newcomer();
    const joined = await accept(token, userId, { displayName: 'Lina T' });
    expect(await joined.json()).toMatchObject({ alreadyMember: false, role: 'user' });
    expect((await named('Lina T'))[0]).toMatchObject({
      userId,
      joinedAt: lina.joinedAt,
      waiting: false,
      invited: false,
      settled: true,
    });
    expect(await assignees()).toEqual([userId, userId]);
    expect(await waitingAccounts()).toBe(0);
    const [profile] = await testDb.db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId));
    expect(profile!.currentFamilyId).toBe(family.familyId);
  });

  it('works once, and again only for the person who used it', async () => {
    const lina = await add();
    const token = await invite(lina.userId);
    const [first, second] = [await newcomer('user_a'), await newcomer('user_b')];
    const both = await Promise.all([accept(token, first), accept(token, second)]);
    expect(both.map(({ status }) => status).sort()).toEqual([200, 404]);

    const winner = both[0]!.status === 200 ? first : second;
    expect(await (await accept(token, winner)).json()).toMatchObject({ alreadyMember: true });
    expect((await request('GET', `invites/${token}`)).status).toBe(404);
    expect(await named('Lina')).toHaveLength(1);
  });

  it('does not take the place when a member tries it', async () => {
    const lina = await add();
    const token = await invite(lina.userId);
    expect(await (await accept(token, family.ownerId)).json()).toMatchObject({
      alreadyMember: true,
      role: 'owner',
    });
    expect((await accept(token, await newcomer())).status).toBe(200);
  });

  it('keeps earlier links working until they are replaced', async () => {
    const lina = await add();
    const [first, second] = [await invite(lina.userId), await invite(lina.userId)];
    expect((await request('GET', `invites/${first}`)).status).toBe(200);
    const third = await invite(lina.userId, true);
    expect((await request('GET', `invites/${first}`)).status).toBe(404);
    expect((await request('GET', `invites/${second}`)).status).toBe(404);
    expect((await request('GET', `invites/${third}`)).status).toBe(200);
  });

  it('is kept only as a hash and goes with the person', async () => {
    const lina = await add();
    const token = await invite(lina.userId);
    expect(JSON.stringify(await testDb.db.select().from(personInvites))).not.toContain(token);
    await send('DELETE', `members/${lina.userId}`, family.ownerId);
    expect((await request('GET', `invites/${token}`)).status).toBe(404);
  });

  it('is made by owners and admins, for people who have not joined', async () => {
    const lina = await add();
    const make = (userId: string, caller: string) =>
      send('POST', `people/${userId}/invite`, caller, {});
    expect((await make(lina.userId, family.memberId)).status).toBe(403);
    expect((await make(lina.userId, family.outsiderId)).status).toBe(404);
    expect((await make(family.memberId, family.ownerId)).status).toBe(409);
  });
});

describe('the family link', () => {
  const familyToken = async () => {
    const [row] = await testDb.db.select().from(families).where(eq(families.id, family.familyId));
    return row!.inviteToken;
  };

  it('takes over nobody and says nothing of who is waiting', async () => {
    const lina = await add();
    await giveWork(lina.userId);
    const token = await familyToken();
    expect(await (await request('GET', `invites/${token}`)).json()).toMatchObject({
      displayName: null,
      place: null,
    });
    await accept(token, await newcomer(), { displayName: 'Lina' });
    expect(await assignees()).toEqual([lina.userId, lina.userId]);
    expect((await members()).find(({ userId }) => userId === 'user_new')).toMatchObject({
      waiting: false,
      settled: false,
    });
  });

  it('lets an admin say who the new member is', async () => {
    const lina = await add();
    await giveWork(lina.userId);
    const userId = await newcomer();
    await accept(await familyToken(), userId);
    const merge = (caller: string) =>
      send('POST', `members/${userId}/merge`, caller, { waitingUserId: lina.userId });
    expect((await merge(family.memberId)).status).toBe(403);
    expect(await (await merge(family.adminId)).json()).toMatchObject({
      userId,
      displayName: 'Lina',
      joinedAt: lina.joinedAt,
      settled: true,
    });
    expect(await assignees()).toEqual([userId, userId]);
    expect(await waitingAccounts()).toBe(0);
    expect(await members()).toHaveLength(4);
    expect((await merge(family.adminId)).status).toBe(404);
  });

  it('remembers that the new member is a different person', async () => {
    await add();
    const userId = await newcomer();
    await accept(await familyToken(), userId);
    expect((await send('POST', `members/${userId}/settle`, family.memberId)).status).toBe(403);
    expect((await send('POST', `members/${userId}/settle`, family.adminId)).status).toBe(200);
    expect((await members()).find((member) => member.userId === userId)!.settled).toBe(true);
  });

  it('never merges someone from another family', async () => {
    const lina = await add();
    expect(
      (
        await send('POST', `members/${family.outsiderId}/merge`, family.ownerId, {
          waitingUserId: lina.userId,
        })
      ).status,
    ).toBe(404);
  });
});

describe('a username for a waiting person', () => {
  const form = (values: object = {}) => ({
    requestId: randomUUID(),
    displayName: 'Lina',
    username: 'lina',
    password: 'mango-river-lamp-42',
    confirmedAge: MIN_LOGIN_AGE,
    ...values,
  });

  it('takes the place, stops the link, and can be sent again', async () => {
    const lina = await add();
    await giveWork(lina.userId);
    const token = await invite(lina.userId);
    const body = form({ waitingUserId: lina.userId });
    for (let i = 0; i < 2; i += 1) {
      const response = await send('POST', 'logins', family.adminId, body);
      expect(response.status).toBe(201);
      expect(await response.json()).toMatchObject({
        userId: 'user_lina',
        joinedAt: lina.joinedAt,
        username: 'lina',
        waiting: false,
      });
    }
    expect(await assignees()).toEqual(['user_lina', 'user_lina']);
    expect(await named('Lina')).toHaveLength(1);
    expect((await request('GET', `invites/${token}`)).status).toBe(404);
  });

  it('makes no login for someone who is gone or for a name that is taken', async () => {
    const lina = await add();
    const taken = form({ waitingUserId: lina.userId, displayName: family.memberId });
    expect((await send('POST', 'logins', family.ownerId, taken)).status).toBe(409);
    await send('DELETE', `members/${lina.userId}`, family.ownerId);
    const gone = form({ waitingUserId: lina.userId });
    expect((await send('POST', 'logins', family.ownerId, gone)).status).toBe(404);
    expect(logins.size).toBe(0);
  });
});

describe('leaving a family with people waiting', () => {
  it('never hands the family to someone who has not joined', async () => {
    await testDb.db.delete(users).where(eq(users.id, family.adminId));
    await testDb.db.delete(users).where(eq(users.id, family.memberId));
    await add();
    const preview = await previewAccountDeletion(testDb.db, family.ownerId);
    expect(preview.ownedFamilies).toMatchObject([{ newOwner: null }]);
    await deleteUserAccount(testDb.db, undefined, family.ownerId);
    expect(await testDb.db.$count(families, eq(families.id, family.familyId))).toBe(0);
    expect(await waitingAccounts()).toBe(0);
  });

  it('goes to a member who has joined, and the waiting ones stay', async () => {
    const lina = await add();
    await deleteUserAccount(testDb.db, undefined, family.ownerId);
    expect(
      await testDb.db.$count(familyMembers, eq(familyMembers.userId, lina.userId)),
    ).toBe(1);
  });
});
