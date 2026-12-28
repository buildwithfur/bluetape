import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AI_CONSENT_VERSION } from '@bluetape/core/contracts';
import type {
  AcceptInviteResult,
  ApiKey,
  CreatedApiKey,
  FamilyDetail,
  FamilyMember,
  FamilySummary,
  InviteLookup,
  Profile,
  RevokedApiKey,
} from '@bluetape/core/contracts';
import { createApp } from '../src/app.js';
import { createClerkAuthProvider } from '../src/auth/clerk.js';
import { apiKeys } from '../src/db/schema.js';
import { createTestAuthProvider, TEST_USER_HEADER } from './helpers/auth.js';
import { createTestDatabase, type TestDatabase } from './helpers/db.js';

let testDb: TestDatabase;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  testDb = await createTestDatabase();
  app = createApp({
    checkDb: async () => {},
    db: testDb.db,
    authProvider: createTestAuthProvider(),
  });
});

beforeEach(async () => {
  await testDb.reset();
});

afterAll(async () => {
  await testDb.close();
});

async function bodyOf<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

function request(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  userId?: string,
  body?: unknown,
): Promise<Response> {
  const headers = new Headers();
  if (userId) {
    headers.set(TEST_USER_HEADER, userId);
  }
  if (body !== undefined) {
    headers.set('content-type', 'application/json');
  }
  return Promise.resolve(
    app.request(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
}

async function ensureProfile(
  userId: string,
  displayName = userId,
): Promise<Profile> {
  const response = await request('POST', '/api/v1/profile/ensure', userId, {
    displayName,
  });
  expect(response.status).toBe(200);
  return bodyOf<Profile>(response);
}

async function getProfile(userId: string): Promise<Profile | null> {
  const response = await request('GET', '/api/v1/profile', userId);
  expect(response.status).toBe(200);
  return bodyOf<Profile | null>(response);
}

async function createFamily(
  userId: string,
  name = 'Home',
): Promise<FamilyDetail> {
  await ensureProfile(userId, userId);
  const response = await request('POST', '/api/v1/families', userId, { name });
  expect(response.status).toBe(201);
  return bodyOf<FamilyDetail>(response);
}

/** Creates a family plus one invited member; returns both user IDs + family. */
async function familyWithMember(): Promise<{
  family: FamilyDetail;
  ownerId: string;
  memberId: string;
}> {
  const ownerId = 'user_owner';
  const memberId = 'user_member';
  await ensureProfile(ownerId, 'Owner');
  await ensureProfile(memberId, 'Member');
  const family = await createFamily(ownerId, 'Household');

  const token = family.inviteToken;
  expect(token).toBeTruthy();
  const accepted = await request(
    'POST',
    `/api/v1/invites/${token}/accept`,
    memberId,
    { displayName: 'Member' },
  );
  expect(accepted.status).toBe(200);

  return { family, ownerId, memberId };
}

describe('auth boundary', () => {
  it('returns 401 without authentication', async () => {
    const response = await request('GET', '/api/v1/profile');

    expect(response.status).toBe(401);
    const body = await bodyOf<{ error: { code: string } }>(response);
    expect(body.error.code).toBe('unauthorized');
  });

  it('returns 401 for protected family routes without authentication', async () => {
    const response = await request('GET', '/api/v1/families');
    expect(response.status).toBe(401);
  });

  it('accepts the test principal through the real middleware', async () => {
    const response = await request('POST', '/api/v1/profile/ensure', 'user_a', {
      displayName: 'Alice',
    });
    expect(response.status).toBe(200);
  });

  it('fails closed with 503 auth_not_configured when Clerk keys are absent', async () => {
    const clerkApp = createApp({
      checkDb: async () => {},
      db: testDb.db,
      authProvider: createClerkAuthProvider({}),
    });

    const response = await clerkApp.request('/api/v1/families');

    expect(response.status).toBe(503);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('auth_not_configured');
  });
});

describe('profile', () => {
  it('turns AI consent on and off', async () => {
    await request('POST', '/api/v1/profile/ensure', 'user_a', {});
    for (const aiConsent of [true, false]) {
      const response = await request('PATCH', '/api/v1/profile', 'user_a', {
        aiConsent,
        aiConsentVersion: AI_CONSENT_VERSION,
      });
      expect(await response.json()).toMatchObject({ aiConsent });
    }
  });

  it('does not count AI consent given on an earlier permission screen', async () => {
    await request('POST', '/api/v1/profile/ensure', 'user_a', {});
    const old = await request('PATCH', '/api/v1/profile', 'user_a', { aiConsent: true });
    expect(await old.json()).toMatchObject({ aiConsent: false });
    const now = await request('PATCH', '/api/v1/profile', 'user_a', {
      aiConsent: true,
      aiConsentVersion: AI_CONSENT_VERSION,
    });
    expect(await now.json()).toMatchObject({ aiConsent: true });
  });

  it('keeps when the age rule was confirmed, also for a profile that was there', async () => {
    const confirmed = await request('POST', '/api/v1/profile/ensure', 'user_a', {
      ageConfirmed: true,
    });
    expect(await confirmed.json()).toMatchObject({ ageConfirmed: true });

    expect(await ensureProfile('user_b', 'Bella')).toMatchObject({ ageConfirmed: false });
    const later = await request('POST', '/api/v1/profile/ensure', 'user_b', {
      displayName: 'Someone else',
      ageConfirmed: true,
    });
    expect(await later.json()).toMatchObject({ displayName: 'Bella', ageConfirmed: true });
  });

  it('lets nobody join a family before they are set up', async () => {
    await ensureProfile('user_a', 'Alice');
    const family = await bodyOf<{ inviteToken: string }>(
      await request('POST', '/api/v1/families', 'user_a', { name: 'Home' }),
    );
    const accept = `/api/v1/invites/${family.inviteToken}/accept`;
    expect((await request('POST', accept, 'user_new', {})).status).toBe(404);
    await ensureProfile('user_new', 'Nia');
    expect((await request('POST', accept, 'user_new', {})).status).toBe(200);
  });

  it('ensures and gets a profile with defaults', async () => {
    const created = await ensureProfile('user_a', 'Alice');

    expect(created).toMatchObject({
      userId: 'user_a',
      displayName: 'Alice',
      locale: 'en',
      timezone: 'Asia/Singapore',
      currentFamilyId: null,
      autoTranslateEnabled: false,
      aiConsent: false,
      ageConfirmed: false,
      username: null,
    });
    expect(created.id).toBeTruthy();

    await expect(getProfile('user_a')).resolves.toEqual(created);
  });

  it('updates display name, locale, and timezone', async () => {
    await ensureProfile('user_a', 'Alice');

    const response = await request('PATCH', '/api/v1/profile', 'user_a', {
      displayName: 'Alice B',
      locale: 'id',
      timezone: 'Asia/Jakarta',
    });

    expect(response.status).toBe(200);
    const updated = await bodyOf<Profile>(response);
    expect(updated).toMatchObject({
      displayName: 'Alice B',
      locale: 'id',
      timezone: 'Asia/Jakarta',
    });
    await expect(getProfile('user_a')).resolves.toMatchObject({
      displayName: 'Alice B',
    });
  });

  it('rejects a duplicate create and an empty display name', async () => {
    await ensureProfile('user_a', 'Alice');

    const duplicate = await request('POST', '/api/v1/profile', 'user_a', {
      displayName: 'Alice Again',
    });
    expect(duplicate.status).toBe(409);

    const empty = await request('POST', '/api/v1/profile', 'user_b', {
      displayName: '   ',
    });
    expect(empty.status).toBe(400);

    const noFields = await request('PATCH', '/api/v1/profile', 'user_a', {});
    expect(noFields.status).toBe(400);
  });

  it('returns null before a profile exists', async () => {
    await expect(getProfile('user_missing')).resolves.toBeNull();
  });
});

describe('families', () => {
  it('creates a family, owner membership, and currentFamilyId', async () => {
    const profile = await ensureProfile('user_owner', 'Owner Name');
    const response = await request('POST', '/api/v1/families', 'user_owner', {
      name: '  Casa  ',
    });

    expect(response.status).toBe(201);
    const family = await bodyOf<FamilyDetail>(response);
    expect(family).toMatchObject({
      name: 'Casa',
      ownerUserId: 'user_owner',
      role: 'owner',
      displayName: 'Owner Name',
      current: true,
      ownerLocale: profile.locale,
    });
    expect(family.inviteToken).toBeTruthy();

    await expect(getProfile('user_owner')).resolves.toMatchObject({
      currentFamilyId: family.id,
    });

    const listed = await bodyOf<FamilySummary[]>(
      await request('GET', '/api/v1/families', 'user_owner'),
    );
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({
      id: family.id,
      role: 'owner',
      displayName: 'Owner Name',
      current: true,
    });

    const members = await bodyOf<FamilyMember[]>(
      await request('GET', `/api/v1/families/${family.id}/members`, 'user_owner'),
    );
    expect(members).toHaveLength(1);
    expect(members[0]).toMatchObject({
      userId: 'user_owner',
      role: 'owner',
      displayName: 'Owner Name',
      isOwner: true,
      you: true,
    });
  });

  it('joins by invite, exposes the member role, and is idempotent', async () => {
    const ownerId = 'user_owner';
    const guestId = 'user_guest';
    await ensureProfile(ownerId, 'Owner');
    await ensureProfile(guestId, 'Guest');
    const family = await createFamily(ownerId, 'Household');
    const token = family.inviteToken as string;

    const publicLookup = await request('GET', `/api/v1/invites/${token}`);
    expect(publicLookup.status).toBe(200);
    await expect(bodyOf<InviteLookup>(publicLookup)).resolves.toEqual({
      familyId: family.id,
      name: 'Household',
      isMember: false,
      displayName: null,
      place: null,
    });

    const accepted = await request(
      'POST',
      `/api/v1/invites/${token}/accept`,
      guestId,
      { displayName: 'Guest Name' },
    );
    expect(accepted.status).toBe(200);
    await expect(bodyOf<AcceptInviteResult>(accepted)).resolves.toEqual({
      familyId: family.id,
      alreadyMember: false,
      role: 'user',
    });

    const guestView = await bodyOf<FamilyDetail>(
      await request('GET', `/api/v1/families/${family.id}`, guestId),
    );
    expect(guestView.role).toBe('user');
    // Invite tokens are a bearer capability: plain members never receive one.
    expect(guestView.inviteToken).toBeNull();
    await expect(getProfile(guestId)).resolves.toMatchObject({
      currentFamilyId: family.id,
    });

    const again = await request(
      'POST',
      `/api/v1/invites/${token}/accept`,
      guestId,
      {},
    );
    expect(again.status).toBe(200);
    await expect(bodyOf<AcceptInviteResult>(again)).resolves.toMatchObject({
      alreadyMember: true,
      role: 'user',
    });

    const listed = await bodyOf<FamilySummary[]>(
      await request('GET', '/api/v1/families', guestId),
    );
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({
      id: family.id,
      role: 'user',
      displayName: 'Guest Name',
    });

    const invalid = await request(
      'POST',
      '/api/v1/invites/not-a-token/accept',
      guestId,
      {},
    );
    expect(invalid.status).toBe(404);
  });

  it('lets only the owner rename, regenerate, and delete', async () => {
    const { family, ownerId, memberId } = await familyWithMember();

    const memberRename = await request(
      'PATCH',
      `/api/v1/families/${family.id}`,
      memberId,
      { name: 'Hijacked' },
    );
    expect(memberRename.status).toBe(403);

    const memberRegenerate = await request(
      'POST',
      `/api/v1/families/${family.id}/invite-token`,
      memberId,
    );
    expect(memberRegenerate.status).toBe(403);

    const memberDelete = await request(
      'DELETE',
      `/api/v1/families/${family.id}`,
      memberId,
    );
    expect(memberDelete.status).toBe(403);

    const ownerRename = await request(
      'PATCH',
      `/api/v1/families/${family.id}`,
      ownerId,
      { name: 'Renamed House' },
    );
    expect(ownerRename.status).toBe(200);
    await expect(bodyOf<FamilyDetail>(ownerRename)).resolves.toMatchObject({
      name: 'Renamed House',
    });

    const regenerated = await request(
      'POST',
      `/api/v1/families/${family.id}/invite-token`,
      ownerId,
    );
    expect(regenerated.status).toBe(200);
    const { inviteToken } = await bodyOf<{ inviteToken: string }>(regenerated);
    expect(inviteToken).toBeTruthy();
    expect(inviteToken).not.toBe(family.inviteToken);

    const ownerDelete = await request(
      'DELETE',
      `/api/v1/families/${family.id}`,
      ownerId,
    );
    expect(ownerDelete.status).toBe(204);
    expect(
      (await request('GET', `/api/v1/families/${family.id}`, ownerId)).status,
    ).toBe(404);
    await expect(getProfile(ownerId)).resolves.toMatchObject({
      currentFamilyId: null,
    });
  });
});

describe('members of two families', () => {
  it('opens their other family when they leave one or it is deleted', async () => {
    const { family, ownerId, memberId } = await familyWithMember();
    const other = await bodyOf<FamilyDetail>(
      await request('POST', '/api/v1/families', memberId, { name: 'Other House' }),
    );
    const open = (familyId: string) =>
      request('POST', `/api/v1/families/${familyId}/current`, memberId);

    await open(family.id);
    await request('POST', `/api/v1/families/${family.id}/leave`, memberId);
    expect(await getProfile(memberId)).toMatchObject({ currentFamilyId: other.id });

    await request('POST', `/api/v1/invites/${family.inviteToken}/accept`, memberId, {});
    expect(await getProfile(memberId)).toMatchObject({ currentFamilyId: family.id });
    const contents = await request('GET', `/api/v1/families/${family.id}/contents`, ownerId);
    expect(await contents.json()).toEqual({ tasks: 0, shopping: 0, meals: 0, notes: 0 });
    expect(
      (await request('GET', `/api/v1/families/${family.id}/contents`, memberId)).status,
    ).toBe(403);
    await request('DELETE', `/api/v1/families/${family.id}`, ownerId);
    expect(await getProfile(memberId)).toMatchObject({ currentFamilyId: other.id });
  });
});

describe('member management', () => {
  it('lets the owner change roles and remove a member, but not the owner', async () => {
    const { family, ownerId, memberId } = await familyWithMember();

    const promote = await request(
      'PATCH',
      `/api/v1/families/${family.id}/members/${memberId}`,
      ownerId,
      { role: 'admin' },
    );
    expect(promote.status).toBe(200);
    await expect(bodyOf<FamilyMember>(promote)).resolves.toMatchObject({
      userId: memberId,
      role: 'admin',
    });

    const adminCannotSetRole = await request(
      'PATCH',
      `/api/v1/families/${family.id}/members/${memberId}`,
      memberId,
      { role: 'user' },
    );
    expect(adminCannotSetRole.status).toBe(403);

    const ownerRoleChange = await request(
      'PATCH',
      `/api/v1/families/${family.id}/members/${ownerId}`,
      ownerId,
      { role: 'user' },
    );
    expect(ownerRoleChange.status).toBe(409);

    const ownerRemoval = await request(
      'DELETE',
      `/api/v1/families/${family.id}/members/${ownerId}`,
      ownerId,
    );
    expect(ownerRemoval.status).toBe(409);

    const removeMember = await request(
      'DELETE',
      `/api/v1/families/${family.id}/members/${memberId}`,
      ownerId,
    );
    expect(removeMember.status).toBe(204);

    const members = await bodyOf<FamilyMember[]>(
      await request(
        'GET',
        `/api/v1/families/${family.id}/members`,
        ownerId,
      ),
    );
    expect(members.map((member) => member.userId)).toEqual([ownerId]);

    expect(
      (await request('GET', `/api/v1/families/${family.id}`, memberId)).status,
    ).toBe(404);
  });

  it('lets a member leave but not the owner', async () => {
    const { family, ownerId, memberId } = await familyWithMember();

    const leave = await request(
      'POST',
      `/api/v1/families/${family.id}/leave`,
      memberId,
    );
    expect(leave.status).toBe(204);
    await expect(getProfile(memberId)).resolves.toMatchObject({
      currentFamilyId: null,
    });
    await expect(
      bodyOf<FamilySummary[]>(
        await request('GET', '/api/v1/families', memberId),
      ),
    ).resolves.toEqual([]);

    const ownerLeave = await request(
      'POST',
      `/api/v1/families/${family.id}/leave`,
      ownerId,
    );
    expect(ownerLeave.status).toBe(409);
  });
});

describe('API keys', () => {
  it('lets only the owner create/list/revoke and stores only a hash', async () => {
    const { family, ownerId, memberId } = await familyWithMember();

    const memberList = await request(
      'GET',
      `/api/v1/families/${family.id}/api-keys`,
      memberId,
    );
    expect(memberList.status).toBe(403);

    const memberCreate = await request(
      'POST',
      `/api/v1/families/${family.id}/api-keys`,
      memberId,
      { label: 'Nope' },
    );
    expect(memberCreate.status).toBe(403);

    const createdResponse = await request(
      'POST',
      `/api/v1/families/${family.id}/api-keys`,
      ownerId,
      { label: 'Zapier' },
    );
    expect(createdResponse.status).toBe(201);
    const created = await bodyOf<CreatedApiKey>(createdResponse);
    expect(created.key).toMatch(/^[0-9a-f]{64}$/);
    expect(created.apiKey).toMatchObject({ label: 'Zapier' });

    const [stored] = await testDb.db
      .select()
      .from(apiKeys)
      .where(eq(apiKeys.id, created.apiKey.id));
    expect(stored.keyHash).toBe(
      createHash('sha256').update(created.key).digest('hex'),
    );
    expect(stored.keyHash).not.toBe(created.key);
    expect(stored.keyPrefix).toBe(created.key.slice(0, 8));
    expect(stored.familyId).toBe(family.id);
    expect(stored.createdBy).toBe(ownerId);

    const listed = await bodyOf<ApiKey[]>(
      await request(
        'GET',
        `/api/v1/families/${family.id}/api-keys`,
        ownerId,
      ),
    );
    expect(listed).toEqual([created.apiKey]);
    expect(listed[0]).not.toHaveProperty('keyHash');

    const revoked = await request(
      'DELETE',
      `/api/v1/api-keys/${created.apiKey.id}`,
      ownerId,
    );
    expect(revoked.status).toBe(200);
    await expect(bodyOf<RevokedApiKey>(revoked)).resolves.toMatchObject({
      id: created.apiKey.id,
    });

    const [afterRevoke] = await testDb.db
      .select()
      .from(apiKeys)
      .where(eq(apiKeys.id, created.apiKey.id));
    expect(afterRevoke.revokedAt).not.toBeNull();

    await expect(
      bodyOf<ApiKey[]>(
        await request(
          'GET',
          `/api/v1/families/${family.id}/api-keys`,
          ownerId,
        ),
      ),
    ).resolves.toEqual([]);
  });

  it('binds keys to the URL family, ignoring a body familyId', async () => {
    const ownerA = 'user_owner_a';
    const familyA = await createFamily(ownerA, 'A');
    const ownerB = 'user_owner_b';
    const familyB = await createFamily(ownerB, 'B');

    const response = await request(
      'POST',
      `/api/v1/families/${familyA.id}/api-keys`,
      ownerA,
      { label: 'Agent', familyId: familyB.id },
    );
    expect(response.status).toBe(201);
    const created = await bodyOf<CreatedApiKey>(response);

    const [stored] = await testDb.db
      .select()
      .from(apiKeys)
      .where(eq(apiKeys.id, created.apiKey.id));
    expect(stored.familyId).toBe(familyA.id);

    // Owner B is not a member of family A: the key must not be visible.
    const crossFamilyRevoke = await request(
      'DELETE',
      `/api/v1/api-keys/${created.apiKey.id}`,
      ownerB,
    );
    expect(crossFamilyRevoke.status).toBe(404);
  });
});

describe('cross-family isolation', () => {
  it('returns 404 for another family across every scoped route', async () => {
    const ownerA = 'user_owner_a';
    await ensureProfile(ownerA, 'Owner A');
    const familyA = await createFamily(ownerA, 'Family A');

    const outsider = 'user_outsider';
    await ensureProfile(outsider, 'Outsider');
    await createFamily(outsider, 'Family B');

    const paths: Array<[string, string, unknown?]> = [
      ['GET', `/api/v1/families/${familyA.id}`],
      ['GET', `/api/v1/families/${familyA.id}/members`],
      ['PATCH', `/api/v1/families/${familyA.id}`, { name: 'Nope' }],
      ['POST', `/api/v1/families/${familyA.id}/current`],
      ['POST', `/api/v1/families/${familyA.id}/invite-token`],
      ['POST', `/api/v1/families/${familyA.id}/leave`],
      ['DELETE', `/api/v1/families/${familyA.id}`],
      ['GET', `/api/v1/families/${familyA.id}/api-keys`],
      ['POST', `/api/v1/families/${familyA.id}/api-keys`, { label: 'Nope' }],
      [
        'PATCH',
        `/api/v1/families/${familyA.id}/members/${ownerA}`,
        { role: 'user' },
      ],
      [
        'DELETE',
        `/api/v1/families/${familyA.id}/members/${ownerA}`,
      ],
    ];

    for (const [method, path, body] of paths) {
      const response = await request(
        method as 'GET' | 'POST' | 'PATCH' | 'DELETE',
        path,
        outsider,
        body,
      );
      expect(response.status, `${method} ${path}`).toBe(404);
    }
  });
});
