import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  Page,
  PageTitle,
  WikiTarget,
} from '@bluetape/core/contracts/pages';
import { createPageRoutes } from '../src/routes/pages.js';
import { AppError } from '../src/lib/errors.js';
import type { AppEnv } from '../src/auth/middleware.js';
import { files, links, recipes } from '../src/db/schema.js';
import {
  families,
  familyMembers,
  userProfiles,
  users,
} from '../src/db/schema.js';
import { TEST_USER_HEADER } from './helpers/auth.js';
import { createTestDatabase, type TestDatabase } from './helpers/db.js';

let testDb: TestDatabase;
let app: Hono<AppEnv>;

/**
 * Mounts only the pages sub-app in a minimal Hono. A tiny middleware mirrors
 * the real auth middleware's `c.set('userId')`, and `onError` mirrors the
 * production envelope so status/code assertions are meaningful.
 */
beforeAll(async () => {
  testDb = await createTestDatabase();

  const routes = new Hono<AppEnv>();
  routes.use('*', async (c, next) => {
    const userId = c.req.header(TEST_USER_HEADER)?.trim();
    if (userId) c.set('userId', userId);
    await next();
  });
  routes.route('/api/v1/pages', createPageRoutes(testDb.db));
  routes.onError((error, c) => {
    if (error instanceof AppError) {
      return c.json(
        { error: { code: error.code, message: error.message, details: error.details } },
        error.status,
      );
    }
    console.error(error);
    return c.json(
      { error: { code: 'internal_error', message: error.message } },
      500,
    );
  });
  app = routes;
});

beforeEach(async () => {
  await testDb.reset();
});

afterAll(async () => {
  await testDb.close();
});

// ─── Seed helpers ───────────────────────────────────────────────────

interface SeededFamily {
  familyId: string;
  ownerId: string;
  memberId: string;
  adminId: string;
}

async function seedUser(userId: string, displayName = userId): Promise<void> {
  await testDb.db
    .insert(users)
    .values({ id: userId, createdAt: Date.now() })
    .onConflictDoNothing();
  await testDb.db
    .insert(userProfiles)
    .values({
      id: randomUUID(),
      userId,
      displayName,
      locale: 'en',
      timezone: 'Asia/Singapore',
    })
    .onConflictDoNothing();
}

/** Owner + one plain member + one admin member, all active in the family. */
async function seedFamily(name = 'Household'): Promise<SeededFamily> {
  const ownerId = `user_owner_${randomUUID()}`;
  const memberId = `user_member_${randomUUID()}`;
  const adminId = `user_admin_${randomUUID()}`;
  await Promise.all([
    seedUser(ownerId, 'Owner'),
    seedUser(memberId, 'Member'),
    seedUser(adminId, 'Admin'),
  ]);

  const familyId = randomUUID();
  await testDb.db.insert(families).values({
    id: familyId,
    name,
    ownerUserId: ownerId,
    inviteToken: randomUUID(),
    createdAt: Date.now(),
  });

  const rows: Array<[string, string, 'admin' | 'user', string]> = [
    [randomUUID(), ownerId, 'admin', 'Owner'],
    [randomUUID(), memberId, 'user', 'Member'],
    [randomUUID(), adminId, 'admin', 'Admin'],
  ];
  await testDb.db.insert(familyMembers).values(
    rows.map(([id, userId, role, displayName]) => ({
      id,
      familyId,
      userId,
      role,
      displayName,
      joinedAt: Date.now(),
    })),
  );
  for (const userId of [ownerId, memberId, adminId]) {
    await testDb.db
      .update(userProfiles)
      .set({ currentFamilyId: familyId })
      .where(eq(userProfiles.userId, userId));
  }

  return { familyId, ownerId, memberId, adminId };
}

// ─── Request helpers ────────────────────────────────────────────────

async function request(
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  userId?: string,
  body?: unknown,
): Promise<Response> {
  const headers = new Headers();
  if (userId) headers.set(TEST_USER_HEADER, userId);
  if (body !== undefined) headers.set('content-type', 'application/json');
  return app.request(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function bodyOf<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

async function createPage(
  userId: string,
  input: Record<string, unknown>,
): Promise<Page> {
  const response = await request('POST', '/api/v1/pages', userId, input);
  expect(response.status).toBe(201);
  return bodyOf<Page>(response);
}

async function getPage(userId: string, pageId: string): Promise<Page> {
  const response = await request('GET', `/api/v1/pages/${pageId}`, userId);
  expect(response.status).toBe(200);
  return bodyOf<Page>(response);
}

async function sourceLinks(sourcePageId: string) {
  return testDb.db
    .select()
    .from(links)
    .where(eq(links.sourcePageId, sourcePageId));
}

// ─── Notes (type = item) ────────────────────────────────────────────

describe('notes (item pages)', () => {
  it('lets a plain member create but not edit, and an admin edit', async () => {
    const { ownerId, memberId, adminId } = await seedFamily();

    const note = await createPage(memberId, {
      title: 'Wifi password',
      type: 'item',
      content: 'On the router',
      location: 'Utility closet',
    });
    expect(note).toMatchObject({
      title: 'Wifi password',
      type: 'item',
      slug: 'wifi-password',
      content: 'On the router',
      location: 'Utility closet',
      createdBy: memberId,
      updatedBy: memberId,
      pinnedToToday: null,
    });

    const memberEdit = await request(
      'POST',
      '/api/v1/pages',
      memberId,
      { pageId: note.id, title: 'Hijacked', type: 'item', content: '' },
    );
    expect(memberEdit.status).toBe(403);
    expect((await bodyOf<{ error: { code: string } }>(memberEdit)).error.code).toBe(
      'forbidden',
    );

    // Admin member edits a note created by someone else.
    const adminEdit = await request(
      'POST',
      '/api/v1/pages',
      adminId,
      { pageId: note.id, title: 'Wifi password', type: 'item', content: 'Updated' },
    );
    expect(adminEdit.status).toBe(200);
    const edited = await bodyOf<Page>(adminEdit);
    expect(edited.content).toBe('Updated');
    expect(edited.createdBy).toBe(memberId);
    expect(edited.updatedBy).toBe(adminId);

    // Owner is an admin too.
    const ownerEdit = await request(
      'POST',
      '/api/v1/pages',
      ownerId,
      { pageId: note.id, title: 'Wifi password', type: 'item', content: 'Owner edit' },
    );
    expect(ownerEdit.status).toBe(200);
  });

  it('lets only an admin or owner delete a note', async () => {
    const { ownerId, memberId } = await seedFamily();
    const note = await createPage(memberId, {
      title: 'Emergency numbers',
      type: 'item',
      content: '999',
    });
    const path = `/api/v1/pages/${note.id}`;

    expect((await request('DELETE', path, memberId)).status).toBe(403);
    expect((await request('DELETE', path, ownerId)).status).toBe(204);
    expect((await request('GET', path, ownerId)).status).toBe(404);
  });

  it('persists plain photo IDs and clears pinnedToToday for items', async () => {
    const { familyId, memberId } = await seedFamily();
    const fileId = randomUUID();
    await testDb.db.insert(files).values({
      id: fileId,
      key: fileId,
      familyId,
      contentType: 'image/jpeg',
      size: 10,
      status: 'ready',
      createdAt: Date.now(),
    });

    const note = await createPage(memberId, {
      title: 'Fridge photo',
      type: 'item',
      content: '',
      photoId: fileId,
      thumbnailPhotoId: fileId,
      pinnedToToday: true,
    });

    expect(note.photoId).toBe(fileId);
    expect(note.thumbnailPhotoId).toBe(fileId);
    expect(note.pinnedToToday).toBeNull();
  });
});

// ─── Rules ──────────────────────────────────────────────────────────

describe('rules', () => {
  it('rejects member create, and lets an admin create/update/delete', async () => {
    const { memberId, adminId } = await seedFamily();

    const memberCreate = await request('POST', '/api/v1/pages', memberId, {
      title: 'Quiet hours',
      type: 'rule',
      content: 'No noise after 10pm',
    });
    expect(memberCreate.status).toBe(403);

    const rule = await createPage(adminId, {
      title: 'Quiet hours',
      type: 'rule',
      content: 'No noise after 10pm',
      pinnedToToday: true,
    });
    expect(rule).toMatchObject({
      type: 'rule',
      pinnedToToday: true,
      createdBy: adminId,
    });

    const updated = await request('POST', '/api/v1/pages', adminId, {
      pageId: rule.id,
      title: 'Quiet hours',
      type: 'rule',
      content: 'No noise after 10:30pm',
    });
    expect(updated.status).toBe(200);
    await expect(bodyOf<Page>(updated)).resolves.toMatchObject({
      content: 'No noise after 10:30pm',
      pinnedToToday: true,
      createdBy: adminId,
    });

    const removed = await request(
      'DELETE',
      `/api/v1/pages/${rule.id}`,
      adminId,
    );
    expect(removed.status).toBe(204);
    expect(
      (await request('GET', `/api/v1/pages/${rule.id}`, adminId)).status,
    ).toBe(404);
  });

  it('rejects a member deleting a rule', async () => {
    const { memberId, adminId } = await seedFamily();
    const rule = await createPage(adminId, {
      title: 'Guests',
      type: 'rule',
      content: 'Ask first',
    });

    const response = await request('DELETE', `/api/v1/pages/${rule.id}`, memberId);
    expect(response.status).toBe(403);
    await expect(getPage(adminId, rule.id)).resolves.toMatchObject({
      id: rule.id,
    });
  });
});

// ─── Slug + collection routes ───────────────────────────────────────

describe('slugs and collection routes', () => {
  it('generates slugs and enforces uniqueness per family', async () => {
    const { memberId } = await seedFamily();
    const first = await createPage(memberId, {
      title: 'House Rules!',
      type: 'item',
      content: '',
    });
    expect(first.slug).toBe('house-rules');

    const duplicate = await request('POST', '/api/v1/pages', memberId, {
      title: 'house   rules',
      type: 'item',
      content: '',
    });
    expect(duplicate.status).toBe(409);
    expect(await duplicate.json()).toMatchObject({ error: { details: { type: 'item' } } });

    const empty = await request('POST', '/api/v1/pages', memberId, {
      title: '!!!',
      type: 'item',
      content: '',
    });
    expect(empty.status).toBe(400);
  });

  it('keeps Burmese titles apart', async () => {
    const { memberId } = await seedFamily();
    const keys = await createPage(memberId, { title: 'သော့ များ', type: 'item' });
    const soap = await createPage(memberId, { title: 'ဆပ်ပြာ', type: 'item' });
    expect(keys.slug).toBe('သော့-များ');
    expect(soap.slug).toBe('ဆပ်ပြာ');
  });

  it('keeps the language of text that did not change', async () => {
    const { ownerId, adminId } = await seedFamily();
    await testDb.db
      .update(userProfiles)
      .set({ locale: 'id' })
      .where(eq(userProfiles.userId, adminId));
    const rule = await createPage(ownerId, { title: 'Shoes off', type: 'rule', content: 'Always' });
    const response = await request('POST', '/api/v1/pages', adminId, {
      pageId: rule.id,
      title: 'Shoes off',
      type: 'rule',
      content: 'Selalu',
      pinnedToToday: true,
    });
    expect(await bodyOf<Page>(response)).toMatchObject({
      titleLocale: 'en',
      contentLocale: 'id',
      pinnedToToday: true,
    });
  });

  it('lets people link saved recipes, but not unfinished imports', async () => {
    const { familyId, memberId } = await seedFamily();
    const recipe = (id: string, title: string, status: string) => ({
      id,
      familyId,
      title,
      status,
      sourceUrl: `https://food.example/${id}`,
      normalizedSourceUrl: `https://food.example/${id}`,
      sourceType: 'website',
      sourceDomain: 'food.example',
      searchText: '',
      ingredientCount: 0,
      stepCount: 0,
      createdAt: 1,
      updatedAt: 1,
    });
    await testDb.db
      .insert(recipes)
      .values([recipe('r1', 'Chicken stew', 'published'), recipe('r2', 'Half read', 'draft')]);
    const note = await createPage(memberId, {
      title: 'Dinner',
      type: 'item',
      content: 'Cook [[recipe:r1|Chicken stew]]',
    });
    expect(note.content).toBe('Cook [[recipe:r1|Chicken stew]]');

    const targets = await bodyOf<WikiTarget[]>(
      await request('GET', '/api/v1/pages/wiki-targets', memberId),
    );
    expect(targets.map(({ key }) => key).sort()).toEqual(
      ['chicken stew', 'dinner', `page:${note.id}`, 'recipe:r1'].sort(),
    );
  });

  it('serves lists, slug lookup, titles, and wiki targets', async () => {
    const { ownerId, memberId } = await seedFamily();
    const note = await createPage(memberId, {
      title: 'Groceries',
      type: 'item',
      content: 'Milk',
    });
    const rule = await createPage(ownerId, {
      title: 'House Rules',
      type: 'rule',
      content: 'Be kind',
      pinnedToToday: true,
    });
    await createPage(ownerId, {
      title: 'Unpinned Rule',
      type: 'rule',
      content: '',
      pinnedToToday: false,
    });

    const all = await bodyOf<Page[]>(
      await request('GET', '/api/v1/pages', memberId),
    );
    expect(all.map((page) => page.id).sort()).toEqual(
      [note.id, rule.id, all.find((page) => page.title === 'Unpinned Rule')!.id].sort(),
    );

    const items = await bodyOf<Page[]>(
      await request('GET', '/api/v1/pages?type=item', memberId),
    );
    expect(items.map((page) => page.id)).toEqual([note.id]);

    const pinned = await bodyOf<Page[]>(
      await request('GET', '/api/v1/pages?type=rule&pinned=true', memberId),
    );
    expect(pinned.map((page) => page.id)).toEqual([rule.id]);

    const bySlug = await bodyOf<Page>(
      await request('GET', `/api/v1/pages/by-slug/${rule.slug}`, memberId),
    );
    expect(bySlug.id).toBe(rule.id);

    const titles = await bodyOf<PageTitle[]>(
      await request('GET', '/api/v1/pages/titles', memberId),
    );
    expect(titles).toContainEqual({
      id: rule.id,
      title: 'House Rules',
      slug: 'house-rules',
      type: 'rule',
    });

    const targets = await bodyOf<WikiTarget[]>(
      await request('GET', '/api/v1/pages/wiki-targets', memberId),
    );
    expect(targets).toContainEqual({
      key: 'house rules',
      id: rule.id,
      title: 'House Rules',
      slug: 'house-rules',
      type: 'rule',
      photo: null,
    });
    expect(targets).toContainEqual({
      key: `page:${rule.id}`,
      id: rule.id,
      title: 'House Rules',
      slug: 'house-rules',
      type: 'rule',
      photo: null,
    });

    const invalidQuery = await request(
      'GET',
      '/api/v1/pages?type=bogus',
      memberId,
    );
    expect(invalidQuery.status).toBe(400);

    expect(
      (await request('GET', '/api/v1/pages/by-slug/missing', memberId)).status,
    ).toBe(404);
    expect(
      (await request('GET', `/api/v1/pages/${randomUUID()}`, memberId)).status,
    ).toBe(404);
  });
});

// ─── Cross-family isolation ─────────────────────────────────────────

describe('cross-family isolation', () => {
  it('404s another family’s page by ID, slug, edit, and delete', async () => {
    const familyA = await seedFamily('A');
    const familyB = await seedFamily('B');
    const pageB = await createPage(familyB.memberId, {
      title: 'Secret',
      type: 'item',
      content: 'B only',
    });

    const byId = await request(
      'GET',
      `/api/v1/pages/${pageB.id}`,
      familyA.ownerId,
    );
    expect(byId.status).toBe(404);

    const bySlug = await request(
      'GET',
      `/api/v1/pages/by-slug/${pageB.slug}`,
      familyA.ownerId,
    );
    expect(bySlug.status).toBe(404);

    const edit = await request('POST', '/api/v1/pages', familyA.ownerId, {
      pageId: pageB.id,
      title: 'Hijacked',
      type: 'item',
      content: '',
    });
    expect(edit.status).toBe(404);

    const remove = await request(
      'DELETE',
      `/api/v1/pages/${pageB.id}`,
      familyA.ownerId,
    );
    expect(remove.status).toBe(404);

    await expect(getPage(familyB.memberId, pageB.id)).resolves.toMatchObject({
      title: 'Secret',
    });
  });
});

// ─── Wiki link persistence ──────────────────────────────────────────

describe('wiki links', () => {
  it('rebuilds links, resolves existing targets, and keeps broken refs null', async () => {
    const { ownerId, memberId } = await seedFamily();
    const groceries = await createPage(memberId, {
      title: 'Groceries',
      type: 'item',
      content: '',
    });

    const note = await createPage(memberId, {
      title: 'Weekend plan',
      type: 'item',
      content: 'Buy [[groceries]] and call [[Plumber]].',
    });

    // Content is canonicalized to the stable target ID; a missing label falls
    // back to the resolved page title (Convex parity).
    expect(note.content).toBe(
      `Buy [[page:${groceries.id}|Groceries]] and call [[Plumber]].`,
    );

    const firstLinks = await sourceLinks(note.id);
    expect(firstLinks).toHaveLength(2);
    const resolved = firstLinks.find((link) => link.targetPageId !== null);
    expect(resolved).toMatchObject({
      targetTitle: 'Groceries',
      targetPageId: groceries.id,
    });
    const broken = firstLinks.find((link) => link.targetPageId === null);
    expect(broken).toMatchObject({
      targetTitle: 'Plumber',
      targetPageId: null,
    });

    // A second save replaces old rows instead of appending. Editing an
    // existing page is admin-only, so the owner performs it.
    const updated = await request('POST', '/api/v1/pages', ownerId, {
      pageId: note.id,
      title: 'Weekend plan',
      type: 'item',
      content: `See [[page:${groceries.id}]] only.`,
    });
    expect(updated.status).toBe(200);

    const rebuilt = await sourceLinks(note.id);
    expect(rebuilt).toHaveLength(1);
    expect(rebuilt[0]).toMatchObject({
      targetTitle: 'Groceries',
      targetPageId: groceries.id,
    });
    expect(
      (await bodyOf<Page>(updated)).content,
    ).toBe(`See [[page:${groceries.id}|Groceries]] only.`);

    // Renaming the target leaves the stored backlink title readable.
    await request('POST', '/api/v1/pages', ownerId, {
      pageId: groceries.id,
      title: 'Food shopping',
      type: 'item',
      content: '',
    });
    const afterRename = await sourceLinks(note.id);
    expect(afterRename[0].targetTitle).toBe('Groceries');

    // Backlinks are family-scoped via the links table; target still resolves.
    const backlinkRows = await testDb.db
      .select()
      .from(links)
      .where(
        and(
          eq(links.familyId, note.familyId),
          eq(links.targetPageId, groceries.id),
        ),
      );
    expect(backlinkRows).toHaveLength(1);
  });

  it('does not persist a page’s self-link', async () => {
    const { memberId } = await seedFamily();
    const page = await createPage(memberId, {
      title: 'Self',
      type: 'item',
      content: 'I link to [[Self]].',
    });

    expect(await sourceLinks(page.id)).toEqual([]);
    expect(page.content).toBe(`I link to [[page:${page.id}|Self]].`);
  });

  it('leaves escaped and unclosed references untouched', async () => {
    const { memberId } = await seedFamily();
    const page = await createPage(memberId, {
      title: 'Escapes',
      type: 'item',
      content: '\\[[Groceries]] and [[unclosed',
    });

    expect(page.content).toBe('\\[[Groceries]] and [[unclosed');
    expect(await sourceLinks(page.id)).toEqual([]);
  });
});

// ─── Auth ───────────────────────────────────────────────────────────

describe('auth boundary', () => {
  it('returns 401 without a principal', async () => {
    const response = await request('GET', '/api/v1/pages');
    expect(response.status).toBe(401);
  });

  it('returns 404 when the caller has no active family', async () => {
    await seedUser('user_no_family', 'No Family');
    const response = await request('GET', '/api/v1/pages', 'user_no_family');
    expect(response.status).toBe(404);
  });
});
