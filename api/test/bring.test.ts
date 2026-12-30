import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { BringInput } from '@bluetape/core/contracts/bring';
import type { SyncResponse } from '@bluetape/core/contracts/today';
import {
  files,
  groceryItems,
  itemPhotos,
  links,
  pages,
  routineCompletions,
  routines,
  tasks,
} from '../src/db/schema.js';
import { createBringRoutes } from '../src/routes/bring.js';
import { createPageRoutes } from '../src/routes/pages.js';
import { createSyncRoutes } from '../src/routes/today.js';
import { createTestDatabase, type TestDatabase } from './helpers/db.js';
import { bodyOf, createTestApp, request, seedFamily, type FamilySetup } from './helpers/domain.js';

let testDb: TestDatabase;
let app: ReturnType<typeof createTestApp>;
let seed: FamilySetup;

beforeAll(async () => {
  testDb = await createTestDatabase();
  app = createTestApp((routes) => {
    routes.route('/bring', createBringRoutes(testDb.db));
    routes.route('/pages', createPageRoutes(testDb.db));
    routes.route('/', createSyncRoutes(testDb.db));
  });
});

beforeEach(async () => {
  await testDb.reset();
  seed = await seedFamily(testDb.db);
});

afterAll(async () => {
  await testDb.close();
});

const NOTHING: BringInput = { tasks: [], routines: [], shopping: [], itemPhotos: [], pages: [] };
const AT = Date.parse('2026-12-20T04:00:00Z');

const task = (fields: Partial<BringInput['tasks'][number]> = {}): BringInput['tasks'][number] => ({
  id: randomUUID(),
  title: 'Return library books',
  titleLocale: 'en',
  note: null,
  noteLocale: null,
  status: 'pending',
  dueDate: null,
  timeOfDay: null,
  completedAt: null,
  createdAt: AT,
  ...fields,
});

const routine = (
  fields: Partial<BringInput['routines'][number]> = {},
): BringInput['routines'][number] => ({
  id: randomUUID(),
  title: 'Water the plants',
  titleLocale: 'en',
  description: null,
  descriptionLocale: null,
  frequency: 'daily',
  daysOfWeek: null,
  dayOfMonth: null,
  sortOrder: 0,
  isActive: true,
  timeOfDay: null,
  doneOn: [],
  ...fields,
});

const page = (fields: Partial<BringInput['pages'][number]> = {}): BringInput['pages'][number] => ({
  id: randomUUID(),
  title: 'Wi-Fi',
  titleLocale: 'en',
  type: 'item',
  content: '',
  contentLocale: 'en',
  location: null,
  locationLocale: null,
  photoId: null,
  thumbnailPhotoId: null,
  pinnedToToday: null,
  createdAt: AT,
  updatedAt: AT,
  ...fields,
});

const send = (userId: string, input: Partial<BringInput>) =>
  request(app, 'POST', '/bring', userId, { ...NOTHING, ...input });

async function upload(familyId: string): Promise<string> {
  const id = randomUUID();
  await testDb.db.insert(files).values({
    id,
    key: id,
    familyId,
    contentType: 'image/jpeg',
    size: 1,
    createdAt: AT,
  });
  return id;
}

describe('bringing what was made without an account', () => {
  it('adds everything to the family as the person’s own, with its dates and ticks', async () => {
    const photoId = await upload(seed.familyId);
    const guest = page({ title: 'Guest room', photoId });
    const linking = page({ content: `Password: [[page:${guest.id}|Guest room]]` });
    const plants = routine({ doneOn: ['2026-12-19', '2026-12-20', '2026-12-20'] });
    const response = await send(seed.ownerId, {
      tasks: [task(), task({ title: 'Call Ana', status: 'done', dueDate: '2026-12-20', completedAt: AT })],
      routines: [plants, routine({ frequency: 'weekly', daysOfWeek: [5, 2] })],
      shopping: [
        { id: randomUUID(), name: 'Milk', nameLocale: 'en', count: 2, status: 'pending', boughtAt: null, createdAt: AT },
        { id: randomUUID(), name: 'Eggs', nameLocale: 'en', count: 1, status: 'bought', boughtAt: AT, createdAt: AT },
      ],
      itemPhotos: [{ item: 'item:milk', photoId, thumbnailPhotoId: null }],
      pages: [linking, guest],
    });
    expect(response.status).toBe(204);

    const sync = await bodyOf<SyncResponse>(
      await request(app, 'GET', '/sync?date=2026-12-20&includeUndated=true', seed.ownerId),
    );
    expect(sync.tasks.map(({ title, status }) => [title, status])).toEqual([
      ['Return library books', 'pending'],
      ['Call Ana', 'done'],
    ]);
    expect(sync.tasks[0]).toMatchObject({ createdBy: seed.ownerId, assigneeId: seed.ownerId, createdAt: AT });
    // 20 December 2026 is a Sunday, so the weekly one is not on it.
    expect(sync.routines).toMatchObject([{ id: plants.id, isDone: true, assigneeId: seed.ownerId }]);
    expect(sync.shopping.map(({ name, status }) => [name, status])).toEqual([
      ['Milk', 'pending'],
      ['Eggs', 'bought'],
    ]);
    const [weekly] = await testDb.db.select().from(routines).where(eq(routines.frequency, 'weekly'));
    expect(weekly).toMatchObject({ daysOfWeek: [2, 5], dayOfWeek: 2 });
    expect(await testDb.db.select().from(links)).toMatchObject([
      { sourcePageId: linking.id, targetPageId: guest.id, targetTitle: 'Guest room' },
    ]);
    expect(await testDb.db.select().from(itemPhotos)).toMatchObject([{ item: 'item:milk', photoId }]);
  });

  it('adds nothing twice when it is sent again', async () => {
    const input = {
      tasks: [task()],
      routines: [routine({ doneOn: ['2026-12-19'] })],
      pages: [page({ content: 'See [[Fuse box]]' })],
    };
    expect((await send(seed.ownerId, input)).status).toBe(204);
    expect((await send(seed.ownerId, input)).status).toBe(204);
    for (const table of [tasks, routines, routineCompletions, pages, links]) {
      expect(await testDb.db.select().from(table)).toHaveLength(1);
    }
  });

  it('gives a note another title when the family has that one', async () => {
    await request(app, 'POST', '/pages', seed.ownerId, { title: 'Wi-Fi', type: 'rule' });
    await send(seed.ownerId, { pages: [page(), page({ title: 'wi-fi' })] });
    const titles = (await testDb.db.select().from(pages)).map(({ title }) => title);
    expect(titles.sort()).toEqual(['Wi-Fi', 'Wi-Fi 2', 'wi-fi 3']);
  });

  it('keeps the family’s own photo of a thing', async () => {
    const [theirs, mine] = [await upload(seed.familyId), await upload(seed.familyId)];
    const photo = (photoId: string) => ({ item: 'item:milk', photoId, thumbnailPhotoId: null });
    await send(seed.ownerId, { itemPhotos: [photo(theirs)] });
    await send(seed.ownerId, { itemPhotos: [photo(mine)] });
    expect(await testDb.db.select().from(itemPhotos)).toMatchObject([{ photoId: theirs }]);
  });

  it('lets a plain member bring all but repeats and house rules', async () => {
    expect((await send(seed.memberId, { routines: [routine()], tasks: [task()] })).status).toBe(403);
    expect((await send(seed.memberId, { pages: [page({ type: 'rule' })] })).status).toBe(403);
    expect(await testDb.db.select().from(tasks)).toHaveLength(0);
    expect((await send(seed.memberId, { tasks: [task()], pages: [page()] })).status).toBe(204);
  });

  it('adds nothing at all when a photo is not the family’s', async () => {
    const photoId = await upload(seed.outsiderFamilyId);
    const response = await send(seed.ownerId, { tasks: [task()], pages: [page({ photoId })] });
    expect(response.status).toBe(404);
    expect(await testDb.db.select().from(tasks)).toHaveLength(0);
  });

  it('never touches another family’s row that has the same ID', async () => {
    const theirs = routine();
    const note = page();
    await send(seed.outsiderId, { routines: [theirs], pages: [note] });
    const response = await send(seed.ownerId, {
      routines: [{ ...theirs, title: 'Mine', doneOn: ['2026-12-21'] }],
      pages: [{ ...note, title: 'Mine', content: '[[Somewhere]]' }],
    });
    expect(response.status).toBe(204);
    expect(await testDb.db.select().from(routines)).toMatchObject([
      { title: 'Water the plants', familyId: seed.outsiderFamilyId },
    ]);
    expect(await testDb.db.select().from(pages)).toMatchObject([{ title: 'Wi-Fi' }]);
    expect(await testDb.db.select().from(routineCompletions)).toHaveLength(0);
    expect(await testDb.db.select().from(links)).toHaveLength(0);
  });

  it('refuses IDs that no phone made', async () => {
    expect((await send(seed.ownerId, { tasks: [task({ id: 'task_1' })] })).status).toBe(400);
    expect(await testDb.db.select().from(groceryItems)).toHaveLength(0);
  });
});
