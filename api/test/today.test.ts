import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  SearchResponse,
  SyncResponse,
  UpcomingItem,
} from '@bluetape/core/contracts/today';
import type { AppEnv } from '../src/auth/middleware.js';
import type { Database } from '../src/db/client.js';
import {
  families,
  familyMembers,
  groceryItems,
  pages,
  recipes,
  routineCompletions,
  routines,
  tasks,
  userProfiles,
  users,
} from '../src/db/schema.js';
import { createSearchRoutes } from '../src/routes/search.js';
import {
  createSyncRoutes,
  createTodayRoutes,
} from '../src/routes/today.js';
import { AppError } from '../src/lib/errors.js';
import { singaporeDayBounds } from '../src/lib/date.js';
import { createTestDatabase, type TestDatabase } from './helpers/db.js';

const DATE = '2026-11-06';
const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.parse(`${DATE}T12:00:00+08:00`);
const SG_START = singaporeDayBounds(DATE).start;

const DAY_OF_WEEK = new Date(`${DATE}T00:00:00Z`).getUTCDay();
const DAY_OF_MONTH = Number(DATE.slice(8, 10));

let testDb: TestDatabase;
let app: Hono<AppEnv>;

beforeAll(async () => {
  testDb = await createTestDatabase();
});

beforeEach(async () => {
  await testDb.reset();
  const db = testDb.db;
  app = new Hono<AppEnv>();
  app.use('*', async (c, next) => {
    const userId = c.req.header('x-test-user-id')?.trim();
    if (userId) c.set('userId', userId);
    await next();
  });
  app.route('/api/v1', createSyncRoutes(db));
  app.route('/api/v1/today', createTodayRoutes(db));
  app.route('/api/v1/search', createSearchRoutes(db));
  // Mirror the production error envelope; a bare Hono app would turn every
  // AppError into an opaque 500.
  app.onError((error, c) => {
    if (error instanceof AppError) {
      return c.json(
        {
          error: {
            code: error.code,
            message: error.message,
            ...(error.details !== undefined ? { details: error.details } : {}),
          },
        },
        error.status,
      );
    }
    throw error;
  });
});

afterAll(async () => {
  await testDb.close();
});

// ─── Seed helpers ───────────────────────────────────────────────────

interface SeedFamily {
  familyId: string;
  ownerId: string;
  memberId: string;
}

function id(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

async function insertUser(db: Database, userId: string): Promise<void> {
  await db.insert(users).values({ id: userId, createdAt: NOW });
}

async function seedFamily(
  db: Database,
  label: string,
): Promise<SeedFamily> {
  const familyId = id(`family_${label}`);
  const ownerId = id(`user_${label}_owner`);
  const memberId = id(`user_${label}_member`);

  await insertUser(db, ownerId);
  await insertUser(db, memberId);
  await db.insert(families).values({
    id: familyId,
    name: `Family ${label}`,
    ownerUserId: ownerId,
    inviteToken: id('invite'),
    createdAt: NOW,
  });
  await db.insert(familyMembers).values([
    {
      id: id('member'),
      familyId,
      userId: ownerId,
      role: 'admin',
      displayName: `Owner ${label}`,
      joinedAt: NOW,
    },
    {
      id: id('member'),
      familyId,
      userId: memberId,
      role: 'user',
      displayName: `Member ${label}`,
      joinedAt: NOW,
    },
  ]);
  await db.insert(userProfiles).values([
    {
      id: id('profile'),
      userId: ownerId,
      displayName: `Owner ${label}`,
      locale: 'en',
      timezone: 'Asia/Singapore',
      currentFamilyId: familyId,
    },
    {
      id: id('profile'),
      userId: memberId,
      displayName: `Member ${label}`,
      locale: 'en',
      timezone: 'Asia/Singapore',
      currentFamilyId: familyId,
    },
  ]);

  return { familyId, ownerId, memberId };
}

interface RoutineSeed {
  id: string;
  familyId: string;
  title: string;
  frequency: 'daily' | 'weekdays' | 'weekly' | 'monthly';
  dayOfWeek?: number | null;
  dayOfMonth?: number | null;
  sortOrder?: number;
  isActive?: boolean;
}

async function insertRoutine(
  db: Database,
  seed: RoutineSeed,
): Promise<string> {
  await db.insert(routines).values({
    id: seed.id,
    familyId: seed.familyId,
    title: seed.title,
    frequency: seed.frequency,
    dayOfWeek: seed.dayOfWeek ?? null,
    daysOfWeek: seed.dayOfWeek == null ? null : [seed.dayOfWeek],
    dayOfMonth: seed.dayOfMonth ?? null,
    sortOrder: seed.sortOrder ?? 0,
    isActive: seed.isActive ?? true,
  });
  return seed.id;
}

async function insertCompletion(
  db: Database,
  familyId: string,
  routineId: string,
  date: string,
  completedBy: string | null,
): Promise<void> {
  await db.insert(routineCompletions).values({
    id: id('completion'),
    familyId,
    routineId,
    date,
    completedBy,
  });
}

interface TaskSeed {
  id: string;
  familyId: string;
  title: string;
  status?: 'pending' | 'done';
  dueDate?: string | null;
  completedAt?: number | null;
  createdAt?: number;
  createdBy?: string | null;
}

async function insertTask(db: Database, seed: TaskSeed): Promise<string> {
  await db.insert(tasks).values({
    id: seed.id,
    familyId: seed.familyId,
    title: seed.title,
    status: seed.status ?? 'pending',
    dueDate: seed.dueDate ?? null,
    completedAt: seed.completedAt ?? null,
    createdAt: seed.createdAt ?? NOW,
    createdBy: seed.createdBy ?? null,
  });
  return seed.id;
}

async function insertGrocery(
  db: Database,
  seed: {
    id: string;
    familyId: string;
    name: string;
    status?: 'pending' | 'bought';
    boughtAt?: number | null;
    createdAt?: number;
  },
): Promise<string> {
  await db.insert(groceryItems).values({
    id: seed.id,
    familyId: seed.familyId,
    name: seed.name,
    status: seed.status ?? 'pending',
    boughtAt: seed.boughtAt ?? null,
    createdAt: seed.createdAt ?? NOW,
  });
  return seed.id;
}

async function insertPage(
  db: Database,
  seed: {
    id: string;
    familyId: string;
    title: string;
    slug?: string;
    type?: 'item' | 'rule';
    content?: string;
    location?: string | null;
    pinnedToToday?: boolean;
    updatedAt?: number;
  },
): Promise<string> {
  await db.insert(pages).values({
    id: seed.id,
    familyId: seed.familyId,
    title: seed.title,
    slug: seed.slug ?? seed.id,
    type: seed.type ?? 'item',
    content: seed.content ?? '',
    location: seed.location ?? null,
    pinnedToToday: seed.pinnedToToday ?? null,
    updatedAt: seed.updatedAt ?? NOW,
  });
  return seed.id;
}

async function insertRecipe(
  db: Database,
  seed: {
    id: string;
    familyId: string;
    title: string;
    searchText: string;
    status?: 'draft' | 'published';
  },
): Promise<string> {
  await db.insert(recipes).values({
    id: seed.id,
    familyId: seed.familyId,
    title: seed.title,
    status: seed.status ?? 'published',
    sourceUrl: 'https://example.com/recipe',
    normalizedSourceUrl: 'https://example.com/recipe',
    sourceType: 'website',
    sourceDomain: 'example.com',
    searchText: seed.searchText,
    ingredientCount: 1,
    stepCount: 1,
    createdAt: NOW,
    updatedAt: NOW,
  });
  return seed.id;
}

// ─── Request helpers ────────────────────────────────────────────────

function get(path: string, userId?: string): Promise<Response> {
  const headers = new Headers();
  if (userId) headers.set('x-test-user-id', userId);
  return Promise.resolve(app.request(path, { method: 'GET', headers }));
}

async function bodyOf<T>(response: Response, status = 200): Promise<T> {
  expect(response.status).toBe(status);
  return (await response.json()) as T;
}

function sync(path: string, userId: string): Promise<SyncResponse> {
  return get(path, userId).then((response) =>
    bodyOf<SyncResponse>(response),
  );
}

// ─── Tests ──────────────────────────────────────────────────────────

describe('sync', () => {
  it('returns 401 without an authenticated user', async () => {
    const response = await get(`/api/v1/sync?date=${DATE}`);
    expect(response.status).toBe(401);
  });

  it('returns 404 when the caller has no active family', async () => {
    const userId = id('user_solo');
    await insertUser(testDb.db, userId);
    await testDb.db.insert(userProfiles).values({
      id: id('profile'),
      userId,
      displayName: 'Solo',
      currentFamilyId: null,
    });

    const response = await get(`/api/v1/sync?date=${DATE}`, userId);
    expect(response.status).toBe(404);
  });

  it('returns 404 for a profile pointing at a family without membership', async () => {
    const seeded = await seedFamily(testDb.db, 'a');
    const outsider = id('user_outsider');
    await insertUser(testDb.db, outsider);
    await testDb.db.insert(userProfiles).values({
      id: id('profile'),
      userId: outsider,
      displayName: 'Outsider',
      currentFamilyId: seeded.familyId,
    });

    const response = await get(`/api/v1/sync?date=${DATE}`, outsider);
    expect(response.status).toBe(404);
  });

  it('rejects invalid dates with 400', async () => {
    const { ownerId } = await seedFamily(testDb.db, 'a');
    const invalid = await get('/api/v1/sync?date=2026-02-31', ownerId);
    expect(invalid.status).toBe(400);

    const malformed = await get('/api/v1/sync?date=not-a-date', ownerId);
    expect(malformed.status).toBe(400);
  });

  it('filters routines by daily/weekly/monthly schedule and sorts by sortOrder', async () => {
    const db = testDb.db;
    const { familyId, ownerId, memberId } = await seedFamily(db, 'a');

    await insertRoutine(db, {
      id: 'r_weekly_match',
      familyId,
      title: 'Weekly match',
      frequency: 'weekly',
      dayOfWeek: DAY_OF_WEEK,
      sortOrder: 1,
    });
    await insertRoutine(db, {
      id: 'r_daily',
      familyId,
      title: 'Daily',
      frequency: 'daily',
      sortOrder: 2,
    });
    await insertRoutine(db, {
      id: 'r_monthly_match',
      familyId,
      title: 'Monthly match',
      frequency: 'monthly',
      dayOfMonth: DAY_OF_MONTH,
      sortOrder: 3,
    });
    await insertRoutine(db, {
      id: 'r_weekly_miss',
      familyId,
      title: 'Weekly miss',
      frequency: 'weekly',
      dayOfWeek: (DAY_OF_WEEK + 3) % 7,
      sortOrder: 4,
    });
    await insertRoutine(db, {
      id: 'r_monthly_miss',
      familyId,
      title: 'Monthly miss',
      frequency: 'monthly',
      dayOfMonth: DAY_OF_MONTH === 1 ? 2 : 1,
      sortOrder: 5,
    });
    await insertRoutine(db, {
      id: 'r_inactive',
      familyId,
      title: 'Inactive daily',
      frequency: 'daily',
      sortOrder: 6,
      isActive: false,
    });
    await insertCompletion(db, familyId, 'r_daily', DATE, memberId);

    const result = await sync(
      `/api/v1/sync?date=${DATE}`,
      ownerId,
    );

    expect(result.date).toBe(DATE);
    expect(result.family).toEqual({ id: familyId, name: 'Family a' });
    expect(result.role).toBe('owner');
    expect(result.profile.userId).toBe(ownerId);
    expect(result.routines.map((routine) => routine.id)).toEqual([
      'r_weekly_match',
      'r_daily',
      'r_monthly_match',
    ]);

    const daily = result.routines.find((routine) => routine.id === 'r_daily');
    expect(daily).toMatchObject({
      isDone: true,
      completedBy: memberId,
    });
    const weekly = result.routines.find(
      (routine) => routine.id === 'r_weekly_match',
    );
    expect(weekly).toMatchObject({ isDone: false, completedBy: null });
    expect(result.completions).toHaveLength(1);
  });

  it('keeps unfinished work on Today until it is done, but not on other days', async () => {
    const db = testDb.db;
    const { familyId, ownerId } = await seedFamily(db, 'od');
    const base = { familyId, note: null, createdBy: ownerId, createdAt: 1 };
    await db.insert(tasks).values([
      { ...base, id: 't_late', title: 'Late', status: 'pending', dueDate: '2026-11-04' },
      {
        ...base,
        id: 't_late_done',
        title: 'Late, done today',
        status: 'done',
        dueDate: '2026-11-04',
        completedAt: Date.parse('2026-11-06T10:00:00+08:00'),
      },
      { ...base, id: 't_next', title: 'Next week', status: 'pending', dueDate: '2026-11-12' },
    ]);

    const ids = async (query: string) =>
      (await sync(`/api/v1/sync?${query}`, ownerId)).tasks.map((task) => task.id).sort();
    expect(await ids(`date=${DATE}&includeUndated=true`)).toEqual(['t_late', 't_late_done']);
    expect(await ids(`date=2026-11-07&currentDate=${DATE}`)).toEqual([]);
  });

  it('shows weekday routines from Monday to Friday only', async () => {
    const db = testDb.db;
    const { familyId, ownerId } = await seedFamily(db, 'wd');
    await insertRoutine(db, {
      id: 'r_weekdays',
      familyId,
      title: 'Fetch the kids',
      frequency: 'weekdays',
    });

    const titles = async (date: string) =>
      (await sync(`/api/v1/sync?date=${date}`, ownerId)).routines.map(
        (routine) => routine.title,
      );
    expect(await titles('2026-11-06')).toEqual(['Fetch the kids']); // Friday
    expect(await titles('2026-11-07')).toEqual([]); // Saturday
    expect(await titles('2026-11-08')).toEqual([]); // Sunday
    expect(await titles('2026-11-09')).toEqual(['Fetch the kids']); // Monday
  });

  it('includes due, undated (when asked), and completed-today tasks with SG day bounds', async () => {
    const db = testDb.db;
    const { familyId, ownerId } = await seedFamily(db, 'a');
    const end = SG_START + DAY_MS;

    await insertTask(db, {
      id: 't_due',
      familyId,
      title: 'Due today',
      dueDate: DATE,
      createdAt: 10,
    });
    await insertTask(db, {
      id: 't_undated',
      familyId,
      title: 'Undated',
      dueDate: null,
      createdAt: 20,
    });
    await insertTask(db, {
      id: 't_done_today',
      familyId,
      title: 'Done today',
      status: 'done',
      dueDate: DATE,
      completedAt: SG_START + 60 * 60 * 1000,
      createdAt: 30,
    });
    await insertTask(db, {
      id: 't_done_undated',
      familyId,
      title: 'Done undated',
      status: 'done',
      dueDate: null,
      completedAt: SG_START + 2 * 60 * 60 * 1000,
      createdAt: 40,
    });
    await insertTask(db, {
      id: 't_done_before_day',
      familyId,
      title: 'Done before day',
      status: 'done',
      dueDate: '2026-11-05',
      completedAt: SG_START - 1,
      createdAt: 50,
    });
    await insertTask(db, {
      id: 't_done_at_end',
      familyId,
      title: 'Done at end',
      status: 'done',
      dueDate: '2026-11-05',
      completedAt: end,
      createdAt: 60,
    });
    await insertTask(db, {
      id: 't_future',
      familyId,
      title: 'Future',
      dueDate: '2026-11-07',
      createdAt: 70,
    });
    await insertTask(db, {
      id: 't_tomorrow_completed_today',
      familyId,
      title: 'Tomorrow but completed today',
      status: 'done',
      dueDate: '2026-11-07',
      completedAt: SG_START + 3 * 60 * 60 * 1000,
      createdAt: 80,
    });

    const plain = await sync(`/api/v1/sync?date=${DATE}`, ownerId);
    expect(plain.tasks.map((task) => task.id)).toEqual([
      't_due',
      't_done_today',
    ]);

    const withUndated = await sync(
      `/api/v1/sync?date=${DATE}&includeUndated=true`,
      ownerId,
    );
    expect(withUndated.tasks.map((task) => task.id)).toEqual([
      't_due',
      't_undated',
      't_done_today',
      't_done_undated',
    ]);
  });

  it('uses currentDate for the completed window and date for shopping', async () => {
    const db = testDb.db;
    const { familyId, ownerId } = await seedFamily(db, 'a');

    await insertTask(db, {
      id: 't_done_current',
      familyId,
      title: 'Done on current date',
      status: 'done',
      dueDate: '2026-11-05',
      completedAt: SG_START + 60 * 60 * 1000,
      createdAt: 10,
    });
    const viewedStart = singaporeDayBounds('2026-11-05').start;
    await insertGrocery(db, {
      id: 'g_bought_view_date',
      familyId,
      name: 'Bought on viewed date',
      status: 'bought',
      boughtAt: viewedStart + 60 * 60 * 1000,
      createdAt: 20,
    });
    await insertGrocery(db, {
      id: 'g_bought_other_day',
      familyId,
      name: 'Bought another day',
      status: 'bought',
      boughtAt: SG_START,
      createdAt: 30,
    });

    // Viewing yesterday while the real "today" is currentDate, completed tasks
    // follow currentDate; shopping follows the viewed date.
    const result = await sync(
      `/api/v1/sync?date=2026-11-05&currentDate=${DATE}`,
      ownerId,
    );
    expect(result.tasks.map((task) => task.id)).toContain('t_done_current');
    expect(result.shopping.map((item) => item.id)).toEqual([
      'g_bought_view_date',
    ]);
  });

  it('keeps a finished task on its own day', async () => {
    const db = testDb.db;
    const { familyId, ownerId } = await seedFamily(db, 'a');
    await insertTask(db, {
      id: 't_done_last_week',
      familyId,
      title: 'Return library books',
      status: 'done',
      dueDate: '2026-11-01',
      completedAt: singaporeDayBounds('2026-11-01').start,
      createdAt: 10,
    });

    const itsDay = await sync(`/api/v1/sync?date=2026-11-01&currentDate=${DATE}`, ownerId);
    const today = await sync(`/api/v1/sync?date=${DATE}&includeUndated=true`, ownerId);
    expect(itsDay.tasks.map((task) => task.id)).toEqual(['t_done_last_week']);
    expect(today.tasks).toEqual([]);
  });

  it('returns pinned rules only and pending plus bought-today shopping', async () => {
    const db = testDb.db;
    const { familyId, ownerId } = await seedFamily(db, 'a');

    await insertPage(db, {
      id: 'p_rule_pinned',
      familyId,
      title: 'Shoes off',
      type: 'rule',
      pinnedToToday: true,
      updatedAt: 10,
    });
    await insertPage(db, {
      id: 'p_rule_unpinned',
      familyId,
      title: 'Dishes',
      type: 'rule',
      pinnedToToday: false,
      updatedAt: 20,
    });
    await insertPage(db, {
      id: 'p_item_pinned',
      familyId,
      title: 'Pinned note',
      type: 'item',
      pinnedToToday: true,
      updatedAt: 30,
    });
    await insertGrocery(db, {
      id: 'g_pending',
      familyId,
      name: 'Milk',
      status: 'pending',
      createdAt: 10,
    });
    await insertGrocery(db, {
      id: 'g_bought_start',
      familyId,
      name: 'Bread',
      status: 'bought',
      boughtAt: SG_START,
      createdAt: 20,
    });
    await insertGrocery(db, {
      id: 'g_bought_yesterday',
      familyId,
      name: 'Eggs',
      status: 'bought',
      boughtAt: SG_START - 1,
      createdAt: 30,
    });
    await insertGrocery(db, {
      id: 'g_bought_at_end',
      familyId,
      name: 'Rice',
      status: 'bought',
      boughtAt: SG_START + DAY_MS,
      createdAt: 40,
    });

    const result = await sync(`/api/v1/sync?date=${DATE}`, ownerId);

    expect(result.pinnedRules.map((page) => page.id)).toEqual([
      'p_rule_pinned',
    ]);
    expect(result.shopping.map((item) => item.id)).toEqual([
      'g_pending',
      'g_bought_start',
    ]);
  });
});

describe('upcoming', () => {
  it('returns the next occurrence of each active routine and future tasks', async () => {
    const db = testDb.db;
    const { familyId, ownerId } = await seedFamily(db, 'a');

    await insertRoutine(db, {
      id: 'r_daily',
      familyId,
      title: 'Daily',
      frequency: 'daily',
      sortOrder: 1,
    });
    await insertRoutine(db, {
      id: 'r_monthly',
      familyId,
      title: 'Monthly',
      frequency: 'monthly',
      // Tomorrow's day-of-month, so the next occurrence is tomorrow too.
      dayOfMonth: 7,
      sortOrder: 2,
    });
    await insertRoutine(db, {
      id: 'r_weekly',
      familyId,
      title: 'Weekly',
      frequency: 'weekly',
      dayOfWeek: (DAY_OF_WEEK + 2) % 7,
      sortOrder: 3,
    });
    await insertRoutine(db, {
      id: 'r_inactive',
      familyId,
      title: 'Inactive',
      frequency: 'daily',
      sortOrder: 4,
      isActive: false,
    });
    await insertRoutine(db, {
      id: 'r_far_monthly',
      familyId,
      title: 'Other monthly',
      frequency: 'monthly',
      dayOfMonth: 24,
      sortOrder: 5,
    });

    await insertTask(db, {
      id: 't_future_1',
      familyId,
      title: 'Future one',
      dueDate: '2026-11-07',
      createdAt: 10,
    });
    await insertTask(db, {
      id: 't_future_2',
      familyId,
      title: 'Future two',
      dueDate: '2026-11-09',
      createdAt: 20,
    });
    await insertTask(db, {
      id: 't_today',
      familyId,
      title: 'Today',
      dueDate: DATE,
      createdAt: 30,
    });
    await insertTask(db, {
      id: 't_done_future',
      familyId,
      title: 'Done future',
      status: 'done',
      dueDate: '2026-11-08',
      completedAt: SG_START,
      createdAt: 40,
    });

    const response = await get(
      `/api/v1/today/upcoming?afterDate=${DATE}`,
      ownerId,
    );
    const items = await bodyOf<UpcomingItem[]>(response);

    expect(
      items.map((item) => `${item.kind}:${item.title}:${item.date}`),
    ).toEqual([
      'routine:Daily:2026-11-07',
      'routine:Monthly:2026-11-07',
      'task:Future one:2026-11-07',
      'routine:Weekly:2026-11-08',
      'task:Future two:2026-11-09',
      'routine:Other monthly:2026-11-24',
    ]);
  });

  it('returns an empty list when nothing is scheduled', async () => {
    const { ownerId } = await seedFamily(testDb.db, 'a');
    const response = await get(
      `/api/v1/today/upcoming?afterDate=${DATE}`,
      ownerId,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([]);
  });
});

describe('search', () => {
  it('rejects a missing or blank q with 400', async () => {
    const { ownerId } = await seedFamily(testDb.db, 'a');

    expect((await get('/api/v1/search', ownerId)).status).toBe(400);
    expect((await get('/api/v1/search?q=', ownerId)).status).toBe(400);
    expect((await get('/api/v1/search?q=%20%20', ownerId)).status).toBe(400);
  });

  it('matches pages by title/content/location, pending tasks, and published recipes', async () => {
    const db = testDb.db;
    const { familyId, ownerId, memberId } = await seedFamily(db, 'a');

    await insertPage(db, {
      id: 'p_title',
      familyId,
      title: 'Washer instructions',
      content: 'Use cold water',
      updatedAt: 10,
    });
    await insertPage(db, {
      id: 'p_content',
      familyId,
      title: 'Laundry notes',
      content: 'The washer door needs a wipe',
      updatedAt: 20,
    });
    await insertPage(db, {
      id: 'p_location',
      familyId,
      title: 'Spare key',
      location: 'Washer room shelf',
      updatedAt: 30,
    });
    await insertPage(db, {
      id: 'p_rule',
      familyId,
      title: 'Washer rule',
      type: 'rule',
      content: 'Empty the washer',
      updatedAt: 40,
    });
    await insertTask(db, {
      id: 't_pending',
      familyId,
      title: 'Fix washer',
      dueDate: null,
      createdAt: 50,
    });
    await insertTask(db, {
      id: 't_done',
      familyId,
      title: 'Washer service',
      status: 'done',
      dueDate: null,
      completedAt: NOW,
      createdAt: 60,
    });
    await insertRecipe(db, {
      id: 'rec_published',
      familyId,
      title: 'Dinner',
      searchText: 'washer-safe pan cleaning',
    });
    await insertRecipe(db, {
      id: 'rec_draft',
      familyId,
      title: 'Washer draft',
      searchText: 'washer',
      status: 'draft',
    });

    await insertRoutine(db, { id: 'r_on', familyId, title: 'Clean washer', frequency: 'daily' });
    await insertRoutine(db, {
      id: 'r_paused',
      familyId,
      title: 'Oil washer',
      frequency: 'daily',
      isActive: false,
    });

    const response = await get('/api/v1/search?q=washer', ownerId);
    const result = await bodyOf<SearchResponse>(response);

    expect(result.query).toBe('washer');
    expect(result.items.map((page) => page.id).sort()).toEqual([
      'p_content',
      'p_location',
      'p_title',
    ]);
    expect(result.rules.map((page) => page.id)).toEqual(['p_rule']);
    expect(result.tasks.map((task) => task.id)).toEqual(['t_pending']);
    expect(result.recipes.map((recipe) => recipe.id)).toEqual([
      'rec_published',
    ]);
    expect(result.routines.map(({ id }) => id).sort()).toEqual(['r_on', 'r_paused']);

    const asMember = await bodyOf<SearchResponse>(
      await get('/api/v1/search?q=washer', memberId),
    );
    expect(asMember.routines.map(({ id }) => id)).toEqual(['r_on']);
  });

  it('treats LIKE wildcards as literal characters', async () => {
    const db = testDb.db;
    const { familyId, ownerId } = await seedFamily(db, 'a');

    await insertPage(db, {
      id: 'p_percent',
      familyId,
      title: '100% cotton care',
      updatedAt: 10,
    });
    await insertPage(db, {
      id: 'p_other',
      familyId,
      title: 'Unrelated note',
      updatedAt: 20,
    });

    const result = await bodyOf<SearchResponse>(
      await get('/api/v1/search?q=100%25', ownerId),
    );
    expect(result.query).toBe('100%');
    expect(result.items.map((page) => page.id)).toEqual(['p_percent']);

    const underscore = await bodyOf<SearchResponse>(
      await get('/api/v1/search?q=%25', ownerId),
    );
    expect(underscore.items.map((page) => page.id)).toEqual(['p_percent']);
  });

  it('scopes results to the caller family', async () => {
    const db = testDb.db;
    const home = await seedFamily(db, 'a');
    const other = await seedFamily(db, 'b');

    await insertPage(db, {
      id: 'p_home',
      familyId: home.familyId,
      title: 'Bike lock',
    });
    await insertPage(db, {
      id: 'p_other',
      familyId: other.familyId,
      title: 'Bike lock other',
    });
    await insertTask(db, {
      id: 't_home',
      familyId: home.familyId,
      title: 'Bike repair',
      createdAt: 10,
    });
    await insertTask(db, {
      id: 't_other',
      familyId: other.familyId,
      title: 'Bike repair other',
      createdAt: 20,
    });
    await insertRecipe(db, {
      id: 'rec_home',
      familyId: home.familyId,
      title: 'Bike snack',
      searchText: 'bike',
    });
    await insertRecipe(db, {
      id: 'rec_other',
      familyId: other.familyId,
      title: 'Bike snack other',
      searchText: 'bike',
    });

    const result = await bodyOf<SearchResponse>(
      await get('/api/v1/search?q=bike', home.memberId),
    );
    expect(result.items.map((page) => page.id)).toEqual(['p_home']);
    expect(result.tasks.map((task) => task.id)).toEqual(['t_home']);
    expect(result.recipes.map((recipe) => recipe.id)).toEqual(['rec_home']);

    const otherResult = await bodyOf<SearchResponse>(
      await get('/api/v1/search?q=bike', other.ownerId),
    );
    expect(otherResult.items.map((page) => page.id)).toEqual(['p_other']);
  });

  it('returns 404 for a non-member', async () => {
    const seeded = await seedFamily(testDb.db, 'a');
    const outsider = id('user_outsider');
    await insertUser(testDb.db, outsider);
    await testDb.db.insert(userProfiles).values({
      id: id('profile'),
      userId: outsider,
      displayName: 'Outsider',
      currentFamilyId: seeded.familyId,
    });

    const response = await get('/api/v1/search?q=anything', outsider);
    expect(response.status).toBe(404);
  });
});
