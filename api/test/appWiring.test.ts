import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createTestAuthProvider } from './helpers/auth.js';
import { createTestDatabase, type TestDatabase } from './helpers/db.js';
import {
  apiKeys,
  families,
  familyMembers,
  userProfiles,
  users,
} from '../src/db/schema.js';
import type { R2Storage, StoredObject } from '../src/storage/r2.js';

const NOW = Date.now();
const API_KEY = 'wiring-test-key';

const storage: R2Storage = {
  async putObject() {},
  async getObject(): Promise<StoredObject | null> {
    return null;
  },
  async deleteObject() {},
};

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

describe('app wiring', () => {
  let testDb: TestDatabase;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    process.env.RECIPE_WORKER_SECRET = 'wiring-worker-secret';
    testDb = await createTestDatabase();
    await testDb.db.insert(users).values({ id: 'user_owner', createdAt: NOW });
    await testDb.db.insert(families).values({
      id: 'family_a',
      name: 'Family A',
      ownerUserId: 'user_owner',
      inviteToken: 'invite_a',
      createdAt: NOW,
    });
    await testDb.db.insert(familyMembers).values({
      id: 'member_owner',
      familyId: 'family_a',
      userId: 'user_owner',
      role: 'admin',
      displayName: 'Owner',
      joinedAt: NOW,
    });
    await testDb.db.insert(userProfiles).values({
      id: 'profile_owner',
      userId: 'user_owner',
      displayName: 'Owner',
      locale: 'en',
      timezone: 'Asia/Singapore',
      currentFamilyId: 'family_a',
    });
    await testDb.db.insert(apiKeys).values({
      id: 'key_a',
      keyHash: sha256(API_KEY),
      familyId: 'family_a',
      createdBy: 'user_owner',
      createdAt: NOW,
    });

    app = createApp({
      checkDb: async () => {},
      db: testDb.db,
      authProvider: createTestAuthProvider(),
      fileStorage: storage,
    });
  });

  afterAll(async () => {
    await testDb?.close();
    delete process.env.RECIPE_WORKER_SECRET;
  });

  it('serves the API-key public route before Clerk auth', async () => {
    const res = await app.request('/api/v1/public/today?date=2026-11-06', {
      headers: { Authorization: `Bearer ${API_KEY}` },
    });
    expect(res.status).toBe(200);
  });

  it('rejects the public route without an API key', async () => {
    const res = await app.request('/api/v1/public/today?date=2026-11-06');
    expect(res.status).toBe(401);
  });

  it('keeps Clerk-protected routes closed without a session', async () => {
    const res = await app.request('/api/v1/profile');
    expect(res.status).toBe(401);
  });

  it('mounts the recipe-worker secret route', async () => {
    const res = await app.request('/recipe-worker/claim', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jobId: 'x' }),
    });
    expect(res.status).toBe(401);
  });
});
