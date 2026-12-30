import { createHash, randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { GroceryItem } from '@bluetape/core/contracts/grocery';
import type { Page } from '@bluetape/core/contracts/pages';
import type { Task } from '@bluetape/core/contracts/tasks';
import type {
  SearchResponse,
  SyncResponse,
} from '@bluetape/core/contracts/today';
import {
  apiKeys,
  familyMembers,
  groceryItems,
  pages,
  tasks,
  userProfiles,
} from '../src/db/schema.js';
import { createPublicApiRoutes } from '../src/routes/publicApi.js';
import {
  apiAgentMemberId,
  apiAgentProfileId,
  apiAgentUserId,
  loadScoped,
} from '../src/services/publicApi.js';
import { createTestDatabase, type TestDatabase } from './helpers/db.js';
import {
  bodyOf,
  createTestApp,
  seedFamily,
  type FamilySetup,
} from './helpers/domain.js';

/**
 * Family-bound public API tests. Keys are seeded directly with a SHA-256 hash
 * (the same representation the API-key service stores) so each test controls
 * the binding without exercising owner-only key creation.
 */

let testDb: TestDatabase;
let app: ReturnType<typeof createTestApp>;
let seed: FamilySetup;

const KEY_A = 'l5b-family-a-secret';
const KEY_B = 'l5b-family-b-secret';
const DATE = '2026-11-06';

beforeAll(async () => {
  testDb = await createTestDatabase();
  app = createTestApp((routes) => {
    routes.route('/api/v1/public', createPublicApiRoutes(testDb.db));
  });
});

beforeEach(async () => {
  await testDb.reset();
  seed = await seedFamily(testDb.db, 'l5b');
  await seedApiKey(seed.familyId, KEY_A);
  await seedApiKey(seed.outsiderFamilyId, KEY_B);
});

afterAll(async () => {
  await testDb.close();
});

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

async function seedApiKey(
  familyId: string,
  token: string,
  options: { revoked?: boolean } = {},
): Promise<void> {
  await testDb.db.insert(apiKeys).values({
    id: randomUUID(),
    keyHash: sha256(token),
    keyPrefix: token.slice(0, 8),
    familyId,
    label: null,
    createdBy: null,
    createdAt: Date.now(),
    revokedAt: options.revoked ? Date.now() : null,
  });
}

function apiRequest(
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  token?: string,
  body?: unknown,
): Promise<Response> {
  const headers = new Headers();
  if (token !== undefined) {
    headers.set('authorization', `Bearer ${token}`);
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

async function createTask(token: string, body: Record<string, unknown> = {}): Promise<Task> {
  const response = await apiRequest('POST', '/api/v1/public/tasks', token, {
    title: 'A-only task',
    dueDate: DATE,
    ...body,
  });
  expect(response.status).toBe(201);
  return bodyOf<Task>(response);
}

async function createShoppingItem(
  token: string,
  body: Record<string, unknown> = {},
): Promise<GroceryItem> {
  const response = await apiRequest('POST', '/api/v1/public/shopping', token, {
    name: 'A-only milk',
    ...body,
  });
  expect(response.status).toBe(201);
  return bodyOf<GroceryItem>(response);
}

async function createNote(
  token: string,
  body: Record<string, unknown> = {},
): Promise<Page> {
  const response = await apiRequest('POST', '/api/v1/public/notes', token, {
    title: 'A-only note',
    content: 'shared keyword',
    ...body,
  });
  expect(response.status).toBe(201);
  return bodyOf<Page>(response);
}

/** Directly seeds a task, shopping item, and note for family B. */
async function seedFamilyBRecords(): Promise<{
  taskId: string;
  itemId: string;
  noteId: string;
}> {
  const taskId = randomUUID();
  const itemId = randomUUID();
  const noteId = randomUUID();
  const now = Date.now();

  await testDb.db.insert(tasks).values({
    id: taskId,
    familyId: seed.outsiderFamilyId,
    title: 'B-only task',
    status: 'pending',
    dueDate: DATE,
    createdAt: now,
  });
  await testDb.db.insert(groceryItems).values({
    id: itemId,
    familyId: seed.outsiderFamilyId,
    name: 'B-only milk',
    count: 1,
    status: 'pending',
    createdAt: now,
  });
  await testDb.db.insert(pages).values({
    id: noteId,
    familyId: seed.outsiderFamilyId,
    title: 'B-only note',
    slug: 'b-only-note',
    type: 'item',
    content: 'shared keyword',
    updatedAt: now,
  });

  return { taskId, itemId, noteId };
}

async function taskStatus(taskId: string): Promise<string | undefined> {
  const [row] = await testDb.db
    .select({ status: tasks.status })
    .from(tasks)
    .where(eq(tasks.id, taskId));
  return row?.status;
}

async function groceryStatus(itemId: string): Promise<string | undefined> {
  const [row] = await testDb.db
    .select({ status: groceryItems.status })
    .from(groceryItems)
    .where(eq(groceryItems.id, itemId));
  return row?.status;
}

describe('API-key authentication', () => {
  it('rejects missing, malformed, invalid, and revoked keys with 401', async () => {
    const missing = await apiRequest('GET', '/api/v1/public/tasks');
    expect(missing.status).toBe(401);
    expect((await bodyOf<{ error: { code: string } }>(missing)).error.code).toBe(
      'unauthorized',
    );

    const malformed = await app.request('/api/v1/public/tasks', {
      headers: { authorization: 'Token not-a-bearer' },
    });
    expect(malformed.status).toBe(401);

    const invalid = await apiRequest(
      'GET',
      '/api/v1/public/tasks',
      'not-a-real-key',
    );
    expect(invalid.status).toBe(401);

    const revokedToken = 'l5b-revoked-secret';
    await seedApiKey(seed.familyId, revokedToken, { revoked: true });
    const revoked = await apiRequest(
      'GET',
      '/api/v1/public/tasks',
      revokedToken,
    );
    expect(revoked.status).toBe(401);
    expect((await bodyOf<{ error: { code: string } }>(revoked)).error.code).toBe(
      'unauthorized',
    );

    const valid = await apiRequest('GET', '/api/v1/public/tasks', KEY_A);
    expect(valid.status).toBe(200);
  });
});

describe('family scoping', () => {
  it('returns only the key family on today/tasks/shopping/notes/search', async () => {
    const taskA = await createTask(KEY_A);
    const itemA = await createShoppingItem(KEY_A);
    const noteA = await createNote(KEY_A);
    const familyB = await seedFamilyBRecords();

    const today = await apiRequest(
      'GET',
      `/api/v1/public/today?date=${DATE}`,
      KEY_A,
    );
    expect(today.status).toBe(200);
    const sync = await bodyOf<SyncResponse>(today);
    expect(sync.family.id).toBe(seed.familyId);
    expect(sync.role).toBe('admin');
    expect(sync.tasks.map((task) => task.id)).toContain(taskA.id);
    expect(sync.tasks.map((task) => task.id)).not.toContain(familyB.taskId);
    expect(sync.shopping.map((item) => item.id)).toContain(itemA.id);
    expect(sync.shopping.map((item) => item.id)).not.toContain(familyB.itemId);

    const taskList = await apiRequest(
      'GET',
      '/api/v1/public/tasks?status=pending',
      KEY_A,
    );
    const tasksBody = await bodyOf<Task[]>(taskList);
    expect(tasksBody.map((task) => task.id)).toEqual([taskA.id]);

    const shopping = await apiRequest(
      'GET',
      '/api/v1/public/shopping',
      KEY_A,
    );
    const shoppingBody = await bodyOf<GroceryItem[]>(shopping);
    expect(shoppingBody.map((item) => item.id)).toEqual([itemA.id]);

    const notes = await apiRequest(
      'GET',
      '/api/v1/public/notes?type=item',
      KEY_A,
    );
    const notesBody = await bodyOf<Page[]>(notes);
    expect(notesBody.map((page) => page.id)).toEqual([noteA.id]);

    const search = await apiRequest(
      'GET',
      '/api/v1/public/search?q=only',
      KEY_A,
    );
    const searchBody = await bodyOf<SearchResponse>(search);
    const searchIds = [
      ...searchBody.items.map((page) => page.id),
      ...searchBody.tasks.map((task) => task.id),
      ...searchBody.rules.map((page) => page.id),
    ];
    expect(searchIds).toContain(noteA.id);
    expect(searchIds).not.toContain(familyB.noteId);
    expect(searchIds).not.toContain(familyB.taskId);
  });

  it('gives the other key its own family, never family A', async () => {
    const taskA = await createTask(KEY_A);
    const familyB = await seedFamilyBRecords();

    const taskList = await apiRequest(
      'GET',
      '/api/v1/public/tasks',
      KEY_B,
    );
    const ids = (await bodyOf<Task[]>(taskList)).map((task) => task.id);
    expect(ids).toContain(familyB.taskId);
    expect(ids).not.toContain(taskA.id);

    const notes = await apiRequest(
      'GET',
      '/api/v1/public/notes',
      KEY_B,
    );
    const noteIds = (await bodyOf<Page[]>(notes)).map((page) => page.id);
    expect(noteIds).toEqual([familyB.noteId]);
  });
});

describe('family authority', () => {
  it('ignores familyId in bodies and queries', async () => {
    const task = await createTask(KEY_A, {
      title: 'Sneaky task',
      familyId: seed.outsiderFamilyId,
    });
    expect(task.familyId).toBe(seed.familyId);

    const item = await createShoppingItem(KEY_A, {
      name: 'Sneaky milk',
      count: 2,
      familyId: seed.outsiderFamilyId,
    });
    expect(item.familyId).toBe(seed.familyId);

    const note = await createNote(KEY_A, {
      title: 'Sneaky note',
      content: 'body family must not win',
      familyId: seed.outsiderFamilyId,
    });
    expect(note.familyId).toBe(seed.familyId);

    const list = await apiRequest(
      'GET',
      `/api/v1/public/tasks?familyId=${seed.outsiderFamilyId}`,
      KEY_A,
    );
    expect(list.status).toBe(200);
    const ids = (await bodyOf<Task[]>(list)).map((row) => row.id);
    expect(ids).toEqual([task.id]);
  });
});

describe('API-agent attribution', () => {
  it('attributes writes to the per-family API agent and keeps its profile current', async () => {
    const agentId = apiAgentUserId(seed.familyId);

    const task = await createTask(KEY_A);
    expect(task.createdBy).toBe(agentId);
    expect(task.titleLocale).toBe('en');

    const item = await createShoppingItem(KEY_A, { count: 3 });
    expect(item.addedBy).toBe(agentId);
    expect(item.count).toBe(3);

    const bought = await apiRequest(
      'POST',
      `/api/v1/public/shopping/${item.id}/bought`,
      KEY_A,
    );
    expect(bought.status).toBe(200);
    const boughtItem = await bodyOf<GroceryItem>(bought);
    expect(boughtItem.status).toBe('bought');
    expect(boughtItem.boughtBy).toBe(agentId);

    const note = await createNote(KEY_A);
    expect(note.createdBy).toBe(agentId);
    expect(note.type).toBe('item');
    expect(note.title).toBe('A-only note');
    expect(note.content).toBe('shared keyword');

    const [profile] = await testDb.db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, agentId));
    expect(profile.id).toBe(apiAgentProfileId(seed.familyId));
    expect(profile.displayName).toBe('API Agent');
    expect(profile.locale).toBe('en');
    expect(profile.timezone).toBe('Asia/Singapore');
    expect(profile.currentFamilyId).toBe(seed.familyId);

    const [membership] = await testDb.db
      .select()
      .from(familyMembers)
      .where(eq(familyMembers.id, apiAgentMemberId(seed.familyId)));
    expect(membership.userId).toBe(agentId);
    expect(membership.familyId).toBe(seed.familyId);
    expect(membership.role).toBe('admin');
    expect(membership.displayName).toBe('API Agent');
  });

  it('keeps agent setup idempotent across requests', async () => {
    const agentId = apiAgentUserId(seed.familyId);

    await createTask(KEY_A);
    await createShoppingItem(KEY_A);
    await createNote(KEY_A);
    await apiRequest('GET', '/api/v1/public/today', KEY_A);

    const profiles = await testDb.db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, agentId));
    expect(profiles).toHaveLength(1);

    const memberships = await testDb.db
      .select()
      .from(familyMembers)
      .where(
        and(
          eq(familyMembers.familyId, seed.familyId),
          eq(familyMembers.userId, agentId),
        ),
      );
    expect(memberships).toHaveLength(1);
  });
});

describe('cross-family IDOR guard', () => {
  it('404s every by-ID route for another family, without writing', async () => {
    const familyB = await seedFamilyBRecords();

    const toggle = await apiRequest(
      'POST',
      `/api/v1/public/tasks/${familyB.taskId}/toggle`,
      KEY_A,
    );
    expect(toggle.status).toBe(404);
    expect((await bodyOf<{ error: { code: string } }>(toggle)).error.code).toBe(
      'not_found',
    );
    expect(await taskStatus(familyB.taskId)).toBe('pending');

    const bought = await apiRequest(
      'POST',
      `/api/v1/public/shopping/${familyB.itemId}/bought`,
      KEY_A,
    );
    expect(bought.status).toBe(404);
    expect(
      (await bodyOf<{ error: { code: string } }>(bought)).error.code,
    ).toBe('not_found');
    expect(await groceryStatus(familyB.itemId)).toBe('pending');

    // Notes have no by-ID public route in V1; `loadScoped` is the shared
    // class-level guard every by-ID handler uses, so assert it directly.
    await expect(
      loadScoped<typeof pages.$inferSelect>(
        testDb.db,
        pages,
        familyB.noteId,
        seed.familyId,
        'Note not found',
      ),
    ).rejects.toMatchObject({ status: 404, code: 'not_found' });

    const missing = await apiRequest(
      'POST',
      `/api/v1/public/tasks/${randomUUID()}/toggle`,
      KEY_A,
    );
    expect(missing.status).toBe(404);
  });

  it('404s family A IDs when used with family B key', async () => {
    const taskA = await createTask(KEY_A);
    const itemA = await createShoppingItem(KEY_A);

    const toggle = await apiRequest(
      'POST',
      `/api/v1/public/tasks/${taskA.id}/toggle`,
      KEY_B,
    );
    expect(toggle.status).toBe(404);
    expect(await taskStatus(taskA.id)).toBe('pending');

    const bought = await apiRequest(
      'POST',
      `/api/v1/public/shopping/${itemA.id}/bought`,
      KEY_B,
    );
    expect(bought.status).toBe(404);
    expect(await groceryStatus(itemA.id)).toBe('pending');
  });
});

describe('public surface', () => {
  it('exposes no delete endpoints', async () => {
    const task = await createTask(KEY_A);
    const item = await createShoppingItem(KEY_A);
    const note = await createNote(KEY_A);

    for (const path of [
      `/api/v1/public/tasks/${task.id}`,
      `/api/v1/public/shopping/${item.id}`,
      `/api/v1/public/notes/${note.id}`,
    ]) {
      const response = await apiRequest('DELETE', path, KEY_A);
      expect(response.status).toBe(404);
    }

    expect((await apiRequest('GET', '/api/v1/public/tasks', KEY_A)).status).toBe(
      200,
    );
    expect((await bodyOf<Task[]>(await apiRequest(
      'GET',
      '/api/v1/public/tasks',
      KEY_A,
    ))).map((row) => row.id)).toContain(task.id);
    expect(await groceryStatus(item.id)).toBe('pending');
  });
});
