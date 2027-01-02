import { randomUUID } from 'node:crypto';
import { MIN_LOGIN_AGE } from '@bluetape/core/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { LoginRefused, type ClerkLogins, type NewLogin } from '../src/auth/clerkAdmin.js';
import { userProfiles } from '../src/db/schema.js';
import { createTestAuthProvider, TEST_USER_HEADER } from './helpers/auth.js';
import { createTestDatabase, type TestDatabase } from './helpers/db.js';
import { seedFamily, type FamilySetup } from './helpers/domain.js';

const PASSWORD = 'mango-river-lamp-42';

/** Stands in for Clerk's accounts. */
function fakeClerk() {
  const accounts = new Map<string, NewLogin & { id: string; email?: string }>();
  const logins: ClerkLogins = {
    async createLogin(login) {
      const before = accounts.get(login.key);
      const taken = [...accounts.values()].some(
        ({ key, username }) => username === login.username && key !== login.key,
      );
      if (taken) throw new LoginRefused('usernameTaken');
      if (login.password.startsWith('password')) throw new LoginRefused('password');
      const id = before?.id ?? `user_${login.username}`;
      accounts.set(login.key, { ...login, id });
      return id;
    },
    async hasOnlyPassword(userId) {
      return ![...accounts.values()].find(({ id }) => id === userId)?.email;
    },
    async resetPassword(userId, password) {
      for (const account of accounts.values()) if (account.id === userId) account.password = password;
    },
  };
  return { accounts, logins };
}

let testDb: TestDatabase;
let clerk: ReturnType<typeof fakeClerk>;
let app: ReturnType<typeof createApp>;
let family: FamilySetup;

const send = (method: string, path: string, userId: string, body?: unknown) =>
  app.request(`/api/v1/families/${path}`, {
    method,
    headers: { [TEST_USER_HEADER]: userId, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });

const form = (values: object = {}) => ({
  requestId: randomUUID(),
  displayName: 'Lina',
  username: 'lina',
  password: PASSWORD,
  confirmedAge: MIN_LOGIN_AGE,
  ...values,
});

const make = (userId: string, values?: object, familyId = family.familyId) =>
  send('POST', `${familyId}/logins`, userId, form(values));

const reset = (userId: string, targetId: string, familyId = family.familyId) =>
  send('POST', `${familyId}/members/${targetId}/password`, userId, {
    password: 'tiger-cloud-spoon-17',
  });

beforeAll(async () => {
  testDb = await createTestDatabase();
});
afterAll(() => testDb.close());
beforeEach(async () => {
  await testDb.reset();
  clerk = fakeClerk();
  app = createApp({
    checkDb: async () => {},
    db: testDb.db,
    authProvider: createTestAuthProvider(),
    clerkLogins: clerk.logins,
  });
  family = await seedFamily(testDb.db);
});

describe('making a username login', () => {
  it('lets the owner and admins add a plain member', async () => {
    const byOwner = await make(family.ownerId);
    expect(byOwner.status).toBe(201);
    expect(await byOwner.json()).toMatchObject({
      displayName: 'Lina',
      username: 'lina',
      role: 'user',
      canResetPassword: true,
    });
    expect((await make(family.adminId, { username: 'rosa' })).status).toBe(201);
    expect((await make(family.memberId, { username: 'adam' })).status).toBe(403);
    expect((await make(family.outsiderId, { username: 'adam' })).status).toBe(404);
  });

  it('opens on the family that made it', async () => {
    await make(family.ownerId);
    const [profile] = await testDb.db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, 'user_lina'));
    expect(profile).toMatchObject({
      currentFamilyId: family.familyId,
      loginFamilyId: family.familyId,
      aiConsentAt: null,
      ageConfirmedAt: expect.any(Number),
    });
  });

  it('gives the same login when the form is sent again', async () => {
    const requestId = randomUUID();
    const first = await make(family.ownerId, { requestId });
    const again = await make(family.ownerId, { requestId, displayName: 'Lina R' });
    expect(again.status).toBe(201);
    const { userId } = (await first.json()) as { userId: string };
    expect(await again.json()).toMatchObject({ userId, displayName: 'Lina R' });
    expect(clerk.accounts.size).toBe(1);
  });

  it('says what was refused', async () => {
    await make(family.ownerId);
    const taken = await make(family.ownerId);
    expect(taken.status).toBe(409);
    expect(await taken.json()).toMatchObject({ error: { details: { reason: 'usernameTaken' } } });
    const weak = await make(family.ownerId, { username: 'rosa', password: 'password-password' });
    expect(weak.status).toBe(400);
    expect(await weak.json()).toMatchObject({ error: { details: { reason: 'password' } } });
  });

  it('needs the current age limit confirmed', async () => {
    expect((await make(family.ownerId, { confirmedAge: undefined })).status).toBe(400);
    expect((await make(family.ownerId, { confirmedAge: MIN_LOGIN_AGE - 1 })).status).toBe(400);
    expect(clerk.accounts.size).toBe(0);
  });
});

describe('resetting a password', () => {
  const passwordOf = (id: string) =>
    [...clerk.accounts.values()].find((account) => account.id === id)?.password;

  it('is for the owner, and for admins on plain members', async () => {
    await make(family.ownerId);
    expect((await reset(family.memberId, 'user_lina')).status).toBe(403);
    expect((await reset('user_lina', 'user_lina')).status).toBe(403);
    expect(passwordOf('user_lina')).toBe(PASSWORD);
    expect((await reset(family.adminId, 'user_lina')).status).toBe(204);
    expect(passwordOf('user_lina')).toBe('tiger-cloud-spoon-17');

    await send('PATCH', `${family.familyId}/members/user_lina`, family.ownerId, { role: 'admin' });
    expect((await reset(family.adminId, 'user_lina')).status).toBe(403);
    expect((await reset(family.ownerId, 'user_lina')).status).toBe(204);
  });

  it('never touches an account the family did not make', async () => {
    expect((await reset(family.ownerId, family.memberId)).status).toBe(403);
    expect((await reset(family.adminId, family.ownerId)).status).toBe(403);
  });

  it('is refused in a second family the person joins', async () => {
    await make(family.ownerId);
    const { inviteToken } = (await (
      await send('GET', family.outsiderFamilyId, family.outsiderId)
    ).json()) as { inviteToken: string };
    await app.request(`/api/v1/invites/${inviteToken}/accept`, {
      method: 'POST',
      headers: { [TEST_USER_HEADER]: 'user_lina' },
    });
    expect((await reset(family.outsiderId, 'user_lina', family.outsiderFamilyId)).status).toBe(403);
    expect(passwordOf('user_lina')).toBe(PASSWORD);
  });

  it('is refused once the person has a sign-in of their own', async () => {
    await make(family.ownerId);
    for (const account of clerk.accounts.values()) account.email = 'lina@example.com';
    expect((await reset(family.ownerId, 'user_lina')).status).toBe(403);
  });

  it('is refused after the person leaves', async () => {
    await make(family.ownerId);
    await send('DELETE', `${family.familyId}/members/user_lina`, family.ownerId);
    expect((await reset(family.ownerId, 'user_lina')).status).toBe(404);
  });
});
