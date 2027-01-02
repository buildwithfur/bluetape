import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createTestAuthProvider } from './helpers/auth.js';
import { createTestDatabase, type TestDatabase } from './helpers/db.js';
import {
  families,
  familyMembers,
  userProfiles,
  users,
} from '../src/db/schema.js';
import type { R2Storage, StoredObject } from '../src/storage/r2.js';
import { registerFile } from '../src/services/files.js';

const AUTH = { 'x-test-user-id': 'user_a' };
const NOW = Date.now();

function fakeStorage() {
  const objects = new Map<string, StoredObject>();

  const storage: R2Storage = {
    async putObject(key, body, contentType) {
      objects.set(key, {
        body,
        contentType,
        contentLength: body.byteLength,
      });
    },
    async getObject(key) {
      return objects.get(key) ?? null;
    },
    async deleteObject(key) {
      objects.delete(key);
    },
  };

  return { storage, objects };
}

describe('file upload/read', () => {
  let testDb: TestDatabase;
  let app: ReturnType<typeof createApp>;
  let fake: ReturnType<typeof fakeStorage>;

  beforeEach(async () => {
    if (!testDb) {
      testDb = await createTestDatabase();
      fake = fakeStorage();
      app = createApp({
        checkDb: async () => {},
        db: testDb.db,
        authProvider: createTestAuthProvider(),
        fileStorage: fake.storage,
      });
    } else {
      await testDb.reset();
      fake.objects.clear();
    }

    await testDb.db.insert(users).values([
      { id: 'user_a', createdAt: NOW },
      { id: 'user_b', createdAt: NOW },
    ]);
    await testDb.db.insert(families).values([
      {
        id: 'fam_a',
        name: 'Family A',
        ownerUserId: 'user_a',
        inviteToken: 'invite_a',
        createdAt: NOW,
      },
      {
        id: 'fam_b',
        name: 'Family B',
        ownerUserId: 'user_b',
        inviteToken: 'invite_b',
        createdAt: NOW,
      },
    ]);
    await testDb.db.insert(familyMembers).values([
      {
        id: 'member_a',
        familyId: 'fam_a',
        userId: 'user_a',
        role: 'admin',
        displayName: 'A',
        joinedAt: NOW,
      },
      {
        id: 'member_b',
        familyId: 'fam_b',
        userId: 'user_b',
        role: 'admin',
        displayName: 'B',
        joinedAt: NOW,
      },
    ]);
    await testDb.db.insert(userProfiles).values([
      {
        id: 'profile_a',
        userId: 'user_a',
        displayName: 'A',
        locale: 'en',
        timezone: 'Asia/Singapore',
        currentFamilyId: 'fam_a',
      },
      {
        id: 'profile_b',
        userId: 'user_b',
        displayName: 'B',
        locale: 'en',
        timezone: 'Asia/Singapore',
        currentFamilyId: 'fam_b',
      },
    ]);
  });

  afterAll(async () => {
    await testDb?.close();
  });

  it('uploads raw bytes and reads them back for a family member', async () => {
    const res = await app.request('/api/v1/files', {
      method: 'POST',
      headers: { ...AUTH, 'content-type': 'image/png' },
      body: new Uint8Array([1, 2, 3, 4]),
    });

    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      fileId: string;
      url: string;
      contentType: string;
      size: number;
    };
    expect(body.contentType).toBe('image/png');
    expect(body.size).toBe(4);
    expect(body.url).toBe(`/api/v1/files/${body.fileId}`);
    expect(fake.objects.has(body.fileId)).toBe(true);

    const read = await app.request(`/api/v1/files/${body.fileId}`, {
      headers: AUTH,
    });
    expect(read.status).toBe(200);
    expect(read.headers.get('content-type')).toBe('image/png');
    expect(read.headers.get('cache-control')).toContain('private');
    expect(new Uint8Array(await read.arrayBuffer())).toEqual(
      new Uint8Array([1, 2, 3, 4]),
    );
  });

  it('requires authentication', async () => {
    const res = await app.request('/api/v1/files', {
      method: 'POST',
      headers: { 'content-type': 'image/png' },
      body: new Uint8Array([1]),
    });
    expect(res.status).toBe(401);
  });

  it('rejects unsupported content types and empty bodies', async () => {
    const unsupported = await app.request('/api/v1/files', {
      method: 'POST',
      headers: { ...AUTH, 'content-type': 'text/plain' },
      body: new Uint8Array([1]),
    });
    expect(unsupported.status).toBe(415);

    const empty = await app.request('/api/v1/files', {
      method: 'POST',
      headers: { ...AUTH, 'content-type': 'image/png' },
      body: new Uint8Array(),
    });
    expect(empty.status).toBe(400);
  });

  it('rejects oversized uploads', async () => {
    const res = await app.request('/api/v1/files', {
      method: 'POST',
      headers: { ...AUTH, 'content-type': 'image/jpeg' },
      body: new Uint8Array(15 * 1024 * 1024 + 1),
    });
    expect(res.status).toBe(413);
  });

  it('does not expose another family’s file', async () => {
    const upload = await app.request('/api/v1/files', {
      method: 'POST',
      headers: { ...AUTH, 'content-type': 'image/webp' },
      body: new Uint8Array([9, 9]),
    });
    const { fileId } = (await upload.json()) as { fileId: string };

    const read = await app.request(`/api/v1/files/${fileId}`, {
      headers: { 'x-test-user-id': 'user_b' },
    });
    expect(read.status).toBe(404);

    const missing = await app.request('/api/v1/files/does-not-exist', {
      headers: AUTH,
    });
    expect(missing.status).toBe(404);
  });

  it('registers an already-uploaded worker file idempotently', async () => {
    await fake.storage.putObject('worker-file', new Uint8Array([7]), 'image/jpeg');

    await registerFile(testDb.db, {
      id: 'worker-file',
      familyId: 'fam_a',
      uploadedBy: 'user_a',
      contentType: 'image/jpeg',
      size: 1,
    });
    await registerFile(testDb.db, {
      id: 'worker-file',
      familyId: 'fam_a',
      uploadedBy: 'user_a',
      contentType: 'image/jpeg',
      size: 1,
    });

    const read = await app.request('/api/v1/files/worker-file', {
      headers: AUTH,
    });
    expect(read.status).toBe(200);
    expect(new Uint8Array(await read.arrayBuffer())).toEqual(
      new Uint8Array([7]),
    );
  });

  it('shows the family its own photo of a thing, by any of its names', async () => {
    const upload = async () => {
      const response = await app.request('/api/v1/files', {
        method: 'POST',
        headers: { ...AUTH, 'content-type': 'image/jpeg' },
        body: new Uint8Array([1, 2, 3]),
      });
      return ((await response.json()) as { fileId: string }).fileId;
    };
    const save = (name: string, photoId: string) =>
      app.request('/api/v1/item-photos', {
        method: 'PUT',
        headers: { ...AUTH, 'content-type': 'application/json' },
        body: JSON.stringify({ name, photoId, thumbnailPhotoId: null }),
      });

    await save('Coconut milk 400 ml', await upload());
    const later = await upload();
    expect((await save('Santan', later)).status).toBe(200);
    expect((await save('Santan', 'not-a-file')).status).toBe(404);

    const list = await app.request('/api/v1/item-photos', { headers: AUTH });
    expect(await list.json()).toEqual([
      { item: 'item:coconut-milk', photoId: later, thumbnailPhotoId: null },
    ]);
  });
});
