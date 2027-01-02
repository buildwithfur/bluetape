import { createHash, createHmac, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  apiKeys,
  deletionRequests,
  families,
  familyMembers,
  files,
  tasks,
  userProfiles,
  users,
} from '../src/db/schema.js';
import { createTestAuthProvider, TEST_USER_HEADER } from './helpers/auth.js';
import { createTestDatabase, type TestDatabase } from './helpers/db.js';
import { seedFamily } from './helpers/domain.js';

// 32 random bytes, base64: the format Svix uses after the `whsec_` prefix.
const WEBHOOK_SECRET = `whsec_${Buffer.from(
  'bluetape-webhook-test-secret-32b',
).toString('base64')}`;

let testDb: TestDatabase;
let app: ReturnType<typeof createApp>;
const clerkDeletes: string[] = [];
let clerkDeleteError: Error | null = null;
const deletedPhotos: string[] = [];

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function webhookHeaders(
  body: string,
  options: {
    id?: string;
    timestamp?: number;
    secret?: string;
    signature?: string;
  } = {},
): Record<string, string> {
  const id = options.id ?? 'msg_test';
  const timestamp =
    options.timestamp ?? Math.floor(Date.now() / 1000);
  const secret = options.secret ?? WEBHOOK_SECRET;
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const signature =
    options.signature ??
    createHmac('sha256', key)
      .update(`${id}.${timestamp}.${body}`)
      .digest('base64');

  return {
    'content-type': 'application/json',
    'svix-id': id,
    'svix-timestamp': String(timestamp),
    'svix-signature': `v1,${signature}`,
  };
}

function postWebhook(
  targetApp: ReturnType<typeof createApp>,
  event: unknown,
  options: Parameters<typeof webhookHeaders>[1] & {
    headers?: Record<string, string>;
  } = {},
): Promise<Response> {
  const body = JSON.stringify(event);
  return Promise.resolve(
    targetApp.request('/api/v1/webhooks/clerk', {
      method: 'POST',
      headers: options.headers ?? webhookHeaders(body, options),
      body,
    }),
  );
}

async function userRow(userId: string) {
  const [row] = await testDb.db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return row;
}

async function familyRow(familyId: string) {
  const [row] = await testDb.db
    .select()
    .from(families)
    .where(eq(families.id, familyId));
  return row;
}

async function insertPhoto(familyId: string): Promise<string> {
  const id = randomUUID();
  await testDb.db.insert(files).values({
    id,
    key: id,
    familyId,
    contentType: 'image/jpeg',
    size: 1,
    status: 'ready',
    createdAt: Date.now(),
  });
  return id;
}

async function previewDeletion(userId: string): Promise<unknown> {
  const response = await app.request('/api/v1/account/deletion', {
    headers: { [TEST_USER_HEADER]: userId },
  });
  return response.json();
}

async function insertTask(familyId: string, createdBy: string): Promise<string> {
  const id = randomUUID();
  await testDb.db.insert(tasks).values({
    id,
    familyId,
    title: 'Shared task',
    status: 'pending',
    createdBy,
    createdAt: Date.now(),
  });
  return id;
}

async function insertApiKey(
  familyId: string,
  createdBy: string,
): Promise<string> {
  const id = randomUUID();
  await testDb.db.insert(apiKeys).values({
    id,
    keyHash: sha256(`key-${id}`),
    familyId,
    createdBy,
    createdAt: Date.now(),
  });
  return id;
}

function deleteAccount(
  userId?: string,
  targetApp: ReturnType<typeof createApp> = app,
): Promise<Response> {
  const headers = new Headers();
  if (userId) headers.set(TEST_USER_HEADER, userId);
  return Promise.resolve(
    targetApp.request('/api/v1/account', { method: 'DELETE', headers }),
  );
}

function userCreatedEvent(
  id: string,
  email: string,
  first: string,
  last: string,
): unknown {
  return {
    type: 'user.created',
    data: {
      id,
      primary_email_address_id: 'email_1',
      email_addresses: [{ id: 'email_1', email_address: email }],
      first_name: first,
      last_name: last,
      created_at: 1_700_000_000_000,
    },
  };
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  app = createApp({
    checkDb: async () => {},
    db: testDb.db,
    authProvider: createTestAuthProvider(),
    clerkWebhookSigningSecret: WEBHOOK_SECRET,
    fileStorage: {
      putObject: async () => {},
      getObject: async () => null,
      deleteObject: async (key) => {
        deletedPhotos.push(key);
      },
    },
    deleteClerkUser: async (userId) => {
      clerkDeletes.push(userId);
      if (clerkDeleteError) throw clerkDeleteError;
    },
  });
});

beforeEach(async () => {
  await testDb.reset();
  clerkDeletes.length = 0;
  deletedPhotos.length = 0;
  clerkDeleteError = null;
});

afterAll(async () => {
  await testDb.close();
});

describe('clerk webhook verification', () => {
  it('accepts a correctly signed event and mirrors the user', async () => {
    const response = await postWebhook(
      app,
      userCreatedEvent('user_webhook', 'new@example.com', 'New', 'User'),
    );

    expect(response.status).toBe(200);
    const row = await userRow('user_webhook');
    expect(row).toMatchObject({
      id: 'user_webhook',
      email: 'new@example.com',
      name: 'New User',
      createdAt: 1_700_000_000_000,
    });
  });

  it('accepts any valid v1 signature when several are listed', async () => {
    const body = JSON.stringify(
      userCreatedEvent('user_multi_sig', 'multi@example.com', 'Multi', 'Sig'),
    );
    const headers = webhookHeaders(body);
    headers['svix-signature'] = `v1,${Buffer.from('wrong').toString('base64')} ${headers['svix-signature']}`;

    const response = await app.request('/api/v1/webhooks/clerk', {
      method: 'POST',
      headers,
      body,
    });

    expect(response.status).toBe(200);
    expect(await userRow('user_multi_sig')).toBeDefined();
  });

  it('rejects a tampered body with an invalid signature', async () => {
    const body = JSON.stringify(
      userCreatedEvent('user_tampered', 'tamper@example.com', 'Tam', 'Per'),
    );
    const headers = webhookHeaders(
      JSON.stringify(userCreatedEvent('other', 'x@example.com', 'X', 'Y')),
    );

    const response = await app.request('/api/v1/webhooks/clerk', {
      method: 'POST',
      headers,
      body,
    });

    expect(response.status).toBe(401);
    expect(await userRow('user_tampered')).toBeUndefined();
  });

  it('rejects missing signature headers', async () => {
    const response = await postWebhook(
      app,
      userCreatedEvent('user_missing', 'missing@example.com', 'Miss', 'Ing'),
      { headers: { 'content-type': 'application/json' } },
    );

    expect(response.status).toBe(401);
  });

  it('rejects a replayed timestamp older than five minutes', async () => {
    const response = await postWebhook(
      app,
      userCreatedEvent('user_stale', 'stale@example.com', 'Stale', 'Event'),
      { timestamp: Math.floor(Date.now() / 1000) - 301 },
    );

    expect(response.status).toBe(401);
    expect(await userRow('user_stale')).toBeUndefined();
  });

  it('rejects a signature made with a different secret', async () => {
    const response = await postWebhook(
      app,
      userCreatedEvent('user_wrong_secret', 'wrong@example.com', 'Wrong', 'Secret'),
      {
        secret: `whsec_${Buffer.from('another-secret-value-32-bytes!!').toString('base64')}`,
      },
    );

    expect(response.status).toBe(401);
  });

  it('returns 503 when the webhook signing secret is not configured', async () => {
    const previous = process.env.CLERK_WEBHOOK_SIGNING_SECRET;
    delete process.env.CLERK_WEBHOOK_SIGNING_SECRET;

    try {
      const appWithoutSecret = createApp({
        checkDb: async () => {},
        db: testDb.db,
        authProvider: createTestAuthProvider(),
      });

      const response = await postWebhook(
        appWithoutSecret,
        userCreatedEvent('user_no_secret', 'nosecret@example.com', 'No', 'Secret'),
      );

      expect(response.status).toBe(503);
    } finally {
      if (previous === undefined) {
        delete process.env.CLERK_WEBHOOK_SIGNING_SECRET;
      } else {
        process.env.CLERK_WEBHOOK_SIGNING_SECRET = previous;
      }
    }
  });

  it('acknowledges unhandled event types with 200', async () => {
    const response = await postWebhook(app, {
      type: 'session.created',
      data: { id: 'sess_1' },
    });

    expect(response.status).toBe(200);
  });
});

describe('clerk webhook user sync', () => {
  it('updates email and name without rewriting createdAt', async () => {
    await postWebhook(
      app,
      userCreatedEvent('user_updated', 'first@example.com', 'First', 'Name'),
    );

    await postWebhook(app, {
      type: 'user.updated',
      data: {
        id: 'user_updated',
        primary_email_address_id: 'email_1',
        email_addresses: [{ id: 'email_1', email_address: 'second@example.com' }],
        first_name: 'Second',
        last_name: 'Name',
        created_at: 1_800_000_000_000,
      },
    });

    const row = await userRow('user_updated');
    expect(row?.email).toBe('second@example.com');
    expect(row?.name).toBe('Second Name');
    expect(row?.createdAt).toBe(1_700_000_000_000);
  });

  it('cleans up a deleted member and anonymizes their content', async () => {
    const seed = await seedFamily(testDb.db, 'whdel');
    const keyId = await insertApiKey(seed.familyId, seed.memberId);
    const taskId = await insertTask(seed.familyId, seed.memberId);

    const response = await postWebhook(app, {
      type: 'user.deleted',
      data: { id: seed.memberId },
    });

    expect(response.status).toBe(200);
    expect(await userRow(seed.memberId)).toBeUndefined();

    const profiles = await testDb.db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, seed.memberId));
    expect(profiles).toHaveLength(0);

    const memberships = await testDb.db
      .select()
      .from(familyMembers)
      .where(eq(familyMembers.userId, seed.memberId));
    expect(memberships).toHaveLength(0);

    const [key] = await testDb.db
      .select()
      .from(apiKeys)
      .where(eq(apiKeys.id, keyId));
    expect(key?.revokedAt).not.toBeNull();

    const [task] = await testDb.db
      .select()
      .from(tasks)
      .where(eq(tasks.id, taskId));
    expect(task).toBeDefined();
    expect(task?.createdBy).toBeNull();

    // Shared family content survives the identity deletion.
    const familyRows = await testDb.db
      .select()
      .from(families)
      .where(eq(families.id, seed.familyId));
    expect(familyRows).toHaveLength(1);

    const audit = await testDb.db
      .select()
      .from(deletionRequests)
      .where(eq(deletionRequests.userId, seed.memberId));
    expect(audit).toHaveLength(1);
  });

  it('hands an owned family over when the Clerk user is deleted', async () => {
    const seed = await seedFamily(testDb.db, 'whowner');

    const response = await postWebhook(app, {
      type: 'user.deleted',
      data: { id: seed.ownerId },
    });

    expect(response.status).toBe(200);
    expect(await userRow(seed.ownerId)).toBeUndefined();
    expect((await familyRow(seed.familyId))?.ownerUserId).toBe(seed.adminId);
  });
});

describe('DELETE /api/v1/account', () => {
  it('requires authentication', async () => {
    const response = await deleteAccount();
    expect(response.status).toBe(401);
  });

  it('hands an owned family to its longest-standing admin', async () => {
    const seed = await seedFamily(testDb.db, 'acctowner');
    const photoId = await insertPhoto(seed.familyId);

    expect(await previewDeletion(seed.ownerId)).toEqual({
      tasks: 0,
      ownedFamilies: [
        { id: seed.familyId, name: 'Household A', newOwner: seed.adminId, contents: null },
      ],
    });

    const response = await deleteAccount(seed.ownerId);

    expect(response.status).toBe(204);
    expect(clerkDeletes).toEqual([seed.ownerId]);
    expect(await userRow(seed.ownerId)).toBeUndefined();
    expect((await familyRow(seed.familyId))?.ownerUserId).toBe(seed.adminId);
    expect(deletedPhotos).not.toContain(photoId);
  });

  it('makes a plain member admin when no admin is left', async () => {
    const seed = await seedFamily(testDb.db, 'acctplain');
    await testDb.db
      .delete(familyMembers)
      .where(eq(familyMembers.userId, seed.adminId));

    await deleteAccount(seed.ownerId);

    expect((await familyRow(seed.familyId))?.ownerUserId).toBe(seed.memberId);
    const [membership] = await testDb.db
      .select()
      .from(familyMembers)
      .where(eq(familyMembers.userId, seed.memberId));
    expect(membership?.role).toBe('admin');
  });

  it('deletes a family with nobody else in it, photos included', async () => {
    const seed = await seedFamily(testDb.db, 'acctsolo');
    const familyId = seed.outsiderFamilyId;
    const photoId = await insertPhoto(familyId);
    const otherPhotoId = await insertPhoto(seed.familyId);
    await insertTask(familyId, seed.outsiderId);

    expect(await previewDeletion(seed.outsiderId)).toEqual({
      // The task goes with the family, so it isn't handed back to anyone.
      tasks: 0,
      ownedFamilies: [
        {
          id: familyId,
          name: 'Household B',
          newOwner: null,
          contents: { tasks: 1, shopping: 0, meals: 0, notes: 0 },
        },
      ],
    });

    const response = await deleteAccount(seed.outsiderId);

    expect(response.status).toBe(204);
    expect(await userRow(seed.outsiderId)).toBeUndefined();
    expect(await familyRow(familyId)).toBeUndefined();
    expect(deletedPhotos).toEqual([photoId]);
    expect(deletedPhotos).not.toContain(otherPhotoId);
  });

  it('survives the webhook arriving at the same time', async () => {
    const seed = await seedFamily(testDb.db, 'acctrace');

    const [direct, webhook] = await Promise.all([
      deleteAccount(seed.ownerId),
      postWebhook(app, { type: 'user.deleted', data: { id: seed.ownerId } }),
    ]);

    expect([direct.status, webhook.status]).toEqual([204, 200]);
    expect((await familyRow(seed.familyId))?.ownerUserId).toBe(seed.adminId);
    const audit = await testDb.db
      .select()
      .from(deletionRequests)
      .where(eq(deletionRequests.userId, seed.ownerId));
    expect(audit).toHaveLength(1);
  });

  it('deletes a member account, revokes keys, anonymizes content and audits', async () => {
    const seed = await seedFamily(testDb.db, 'acctmember');
    const keyId = await insertApiKey(seed.familyId, seed.memberId);
    const taskId = await insertTask(seed.familyId, seed.memberId);

    const response = await deleteAccount(seed.memberId);

    expect(response.status).toBe(204);
    expect(clerkDeletes).toEqual([seed.memberId]);
    expect(await userRow(seed.memberId)).toBeUndefined();

    expect(
      await testDb.db
        .select()
        .from(userProfiles)
        .where(eq(userProfiles.userId, seed.memberId)),
    ).toHaveLength(0);
    expect(
      await testDb.db
        .select()
        .from(familyMembers)
        .where(eq(familyMembers.userId, seed.memberId)),
    ).toHaveLength(0);

    const [key] = await testDb.db
      .select()
      .from(apiKeys)
      .where(eq(apiKeys.id, keyId));
    expect(key?.revokedAt).not.toBeNull();

    const [task] = await testDb.db
      .select()
      .from(tasks)
      .where(eq(tasks.id, taskId));
    expect(task?.createdBy).toBeNull();

    const audit = await testDb.db
      .select()
      .from(deletionRequests)
      .where(eq(deletionRequests.userId, seed.memberId));
    expect(audit).toHaveLength(1);
    expect(audit[0]?.completedAt).not.toBeNull();

    // Family data and the family itself stay.
    const familyRows = await testDb.db
      .select()
      .from(families)
      .where(eq(families.id, seed.familyId));
    expect(familyRows).toHaveLength(1);
  });

  it('returns 502 and leaves the database intact when Clerk deletion fails', async () => {
    const seed = await seedFamily(testDb.db, 'acctfail');
    const keyId = await insertApiKey(seed.familyId, seed.memberId);
    const taskId = await insertTask(seed.familyId, seed.memberId);
    clerkDeleteError = new Error('clerk unavailable');

    const response = await deleteAccount(seed.memberId);

    expect(response.status).toBe(502);
    expect(clerkDeletes).toEqual([seed.memberId]);

    expect(await userRow(seed.memberId)).toBeDefined();
    expect(
      await testDb.db
        .select()
        .from(userProfiles)
        .where(eq(userProfiles.userId, seed.memberId)),
    ).toHaveLength(1);
    expect(
      await testDb.db
        .select()
        .from(familyMembers)
        .where(eq(familyMembers.userId, seed.memberId)),
    ).toHaveLength(1);

    const [key] = await testDb.db
      .select()
      .from(apiKeys)
      .where(eq(apiKeys.id, keyId));
    expect(key?.revokedAt).toBeNull();

    const [task] = await testDb.db
      .select()
      .from(tasks)
      .where(eq(tasks.id, taskId));
    expect(task?.createdBy).toBe(seed.memberId);

    expect(await testDb.db.select().from(deletionRequests)).toHaveLength(0);
  });
});
