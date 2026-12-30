import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  Routine,
  RoutineCompletionState,
} from '@bluetape/core/contracts/routines';
import type { SyncResponse } from '@bluetape/core/contracts/today';
import { routineCompletions, routines } from '../src/db/schema.js';
import { createCompletionRoutes, createRoutineCompletionRoutes } from '../src/routes/completions.js';
import { createRoutineRoutes } from '../src/routes/routines.js';
import { createSyncRoutes } from '../src/routes/today.js';
import { createTestDatabase, type TestDatabase } from './helpers/db.js';
import {
  bodyOf,
  createTestApp,
  request,
  seedFamily,
  type FamilySetup,
} from './helpers/domain.js';

let testDb: TestDatabase;
let app: ReturnType<typeof createTestApp>;
let seed: FamilySetup;

beforeAll(async () => {
  testDb = await createTestDatabase();
  app = createTestApp((routes) => {
    routes.route('/routines', createRoutineRoutes(testDb.db));
    routes.route('/routines', createRoutineCompletionRoutes(testDb.db));
    routes.route('/', createSyncRoutes(testDb.db));
    routes.route('/routine-completions', createCompletionRoutes(testDb.db));
  });
});

beforeEach(async () => {
  await testDb.reset();
  seed = await seedFamily(testDb.db);
});

afterAll(async () => {
  await testDb.close();
});

async function createRoutine(
  userId: string,
  body: Record<string, unknown>,
): Promise<Routine> {
  const response = await request(app, 'POST', '/routines', userId, body);
  expect(response.status).toBe(201);
  return bodyOf<Routine>(response);
}

describe('routine permissions', () => {
  it('lets members list/read but not create, edit, or delete', async () => {
    const routine = await createRoutine(seed.ownerId, {
      title: 'Sweep',
      frequency: 'daily',
    });

    const list = await request(app, 'GET', '/routines', seed.memberId);
    expect(list.status).toBe(200);
    expect(await bodyOf<Routine[]>(list)).toHaveLength(1);

    const get = await request(app, 'GET', `/routines/${routine.id}`, seed.memberId);
    expect(get.status).toBe(200);

    for (const [method, path, body] of [
      ['POST', '/routines', { title: 'Mop', frequency: 'daily' }],
      ['PATCH', `/routines/${routine.id}`, { title: 'Mop' }],
      ['DELETE', `/routines/${routine.id}`, undefined],
    ] as const) {
      const response = await request(app, method, path, seed.memberId, body);
      expect(response.status).toBe(403);
    }
  });

  it('lets admins and owners manage routines', async () => {
    const byAdmin = await createRoutine(seed.adminId, {
      title: 'Wipe',
      frequency: 'daily',
    });
    const byOwner = await createRoutine(seed.ownerId, {
      title: 'Cook',
      frequency: 'daily',
    });
    expect(byAdmin.id).toBeTruthy();
    expect(byOwner.id).toBeTruthy();

    const response = await request(
      app,
      'DELETE',
      `/routines/${byAdmin.id}`,
      seed.adminId,
    );
    expect(response.status).toBe(204);
  });

  it('restricts the inactive/all listing to admins and owners', async () => {
    await createRoutine(seed.ownerId, {
      title: 'Old chore',
      frequency: 'daily',
      isActive: false,
    });

    const memberList = await request(app, 'GET', '/routines', seed.memberId);
    expect(await bodyOf<Routine[]>(memberList)).toHaveLength(0);

    const memberAll = await request(
      app,
      'GET',
      '/routines?active=false',
      seed.memberId,
    );
    expect(memberAll.status).toBe(403);

    const adminAll = await request(
      app,
      'GET',
      '/routines?active=false',
      seed.adminId,
    );
    expect(adminAll.status).toBe(200);
    expect(await bodyOf<Routine[]>(adminAll)).toHaveLength(1);
  });
});

describe('routine scheduling rules', () => {
  it('validates weekly dayOfWeek 0-6 and monthly dayOfMonth 1-31', async () => {
    const missingWeekday = await request(app, 'POST', '/routines', seed.ownerId, {
      title: 'Weekly',
      frequency: 'weekly',
    });
    expect(missingWeekday.status).toBe(400);

    const badWeekday = await request(app, 'POST', '/routines', seed.ownerId, {
      title: 'Weekly',
      frequency: 'weekly',
      dayOfWeek: 7,
    });
    expect(badWeekday.status).toBe(400);

    const missingMonthday = await request(app, 'POST', '/routines', seed.ownerId, {
      title: 'Monthly',
      frequency: 'monthly',
    });
    expect(missingMonthday.status).toBe(400);

    for (const dayOfMonth of [0, 32]) {
      const response = await request(app, 'POST', '/routines', seed.ownerId, {
        title: 'Monthly',
        frequency: 'monthly',
        dayOfMonth,
      });
      expect(response.status).toBe(400);
    }

    const valid = await createRoutine(seed.ownerId, {
      title: 'Monthly valid',
      frequency: 'monthly',
      dayOfMonth: 31,
    });
    expect(valid.dayOfMonth).toBe(31);
  });

  it('repeats on several weekdays, in order and without doubles', async () => {
    const routine = await createRoutine(seed.ownerId, {
      title: 'Change the bedsheets',
      frequency: 'weekly',
      daysOfWeek: [5, 2, 5],
    });
    expect(routine).toMatchObject({ daysOfWeek: [2, 5], dayOfWeek: 2 });

    const due = async (date: string) => {
      const response = await request(app, 'GET', `/sync?date=${date}`, seed.ownerId);
      const body = await bodyOf<SyncResponse>(response);
      return body.routines.map((row) => row.id);
    };
    // Tuesday, Wednesday, Friday.
    expect(await due('2026-12-29')).toEqual([routine.id]);
    expect(await due('2026-12-30')).toEqual([]);
    expect(await due('2027-01-01')).toEqual([routine.id]);

    const none = await request(app, 'PATCH', `/routines/${routine.id}`, seed.ownerId, {
      daysOfWeek: [],
    });
    expect(none.status).toBe(400);
  });

  it('accepts one day from older apps, and drops days a new frequency does not use', async () => {
    const routine = await createRoutine(seed.ownerId, {
      title: 'Mop',
      frequency: 'weekly',
      dayOfWeek: 0,
    });
    expect(routine.daysOfWeek).toEqual([0]);

    const response = await request(app, 'PATCH', `/routines/${routine.id}`, seed.ownerId, {
      frequency: 'monthly',
      dayOfMonth: 3,
    });
    expect(await bodyOf<Routine>(response)).toMatchObject({
      dayOfWeek: null,
      daysOfWeek: null,
      dayOfMonth: 3,
    });
  });

  it('rejects a frequency change that would leave the day invalid', async () => {
    const routine = await createRoutine(seed.ownerId, {
      title: 'Daily',
      frequency: 'daily',
    });

    const response = await request(
      app,
      'PATCH',
      `/routines/${routine.id}`,
      seed.ownerId,
      { frequency: 'weekly' },
    );
    expect(response.status).toBe(400);
  });

  it('assigns sortOrder as max+1 within the family and frequency', async () => {
    const first = await createRoutine(seed.ownerId, {
      title: 'First',
      frequency: 'daily',
    });
    const second = await createRoutine(seed.ownerId, {
      title: 'Second',
      frequency: 'daily',
    });
    const weekly = await createRoutine(seed.ownerId, {
      title: 'Weekly',
      frequency: 'weekly',
      dayOfWeek: 1,
    });
    const explicit = await createRoutine(seed.ownerId, {
      title: 'Explicit',
      frequency: 'daily',
      sortOrder: 10,
    });

    expect(first.sortOrder).toBe(0);
    expect(second.sortOrder).toBe(1);
    expect(weekly.sortOrder).toBe(0);
    expect(explicit.sortOrder).toBe(10);
  });
});

describe('routine completions', () => {
  it('toggles idempotently and scopes to the requested date', async () => {
    const routine = await createRoutine(seed.ownerId, {
      title: 'Water plants',
      frequency: 'daily',
    });

    const before = await request(
      app,
      'GET',
      `/routine-completions?routineId=${routine.id}&date=2026-11-06`,
      seed.memberId,
    );
    expect(await bodyOf<RoutineCompletionState>(before)).toEqual({ isDone: false });

    const first = await request(
      app,
      'POST',
      `/routines/${routine.id}/completions/toggle`,
      seed.memberId,
      { date: '2026-11-06' },
    );
    expect(await bodyOf<RoutineCompletionState>(first)).toEqual({ isDone: true });

    // A different date is a different completion row.
    const otherDate = await request(
      app,
      'GET',
      `/routine-completions?routineId=${routine.id}&date=2026-11-07`,
      seed.memberId,
    );
    expect(await bodyOf<RoutineCompletionState>(otherDate)).toEqual({ isDone: false });

    const second = await request(
      app,
      'POST',
      `/routines/${routine.id}/completions/toggle`,
      seed.memberId,
      { date: '2026-11-06' },
    );
    expect(await bodyOf<RoutineCompletionState>(second)).toEqual({ isDone: false });

    const rows = await testDb.db
      .select()
      .from(routineCompletions)
      .where(eq(routineCompletions.routineId, routine.id));
    expect(rows).toHaveLength(0);
  });

  it('rejects malformed dates with a 400', async () => {
    const routine = await createRoutine(seed.ownerId, {
      title: 'Water plants',
      frequency: 'daily',
    });

    const response = await request(
      app,
      'POST',
      `/routines/${routine.id}/completions/toggle`,
      seed.memberId,
      { date: '06-11-2026' },
    );
    expect(response.status).toBe(400);
  });

  it('cascade-deletes completion history with the routine', async () => {
    const routine = await createRoutine(seed.ownerId, {
      title: 'Clean AC filter',
      frequency: 'monthly',
      dayOfMonth: 1,
    });
    await testDb.db.insert(routineCompletions).values({
      id: randomUUID(),
      familyId: seed.familyId,
      routineId: routine.id,
      date: '2026-11-01',
      completedBy: seed.memberId,
    });

    const response = await request(
      app,
      'DELETE',
      `/routines/${routine.id}`,
      seed.ownerId,
    );
    expect(response.status).toBe(204);

    const remaining = await testDb.db
      .select()
      .from(routineCompletions)
      .where(eq(routineCompletions.routineId, routine.id));
    expect(remaining).toHaveLength(0);
    const routineRows = await testDb.db
      .select()
      .from(routines)
      .where(eq(routines.id, routine.id));
    expect(routineRows).toHaveLength(0);
  });
});

describe('routine family scoping', () => {
  it('returns 404 for every by-ID route from another family', async () => {
    const routine = await createRoutine(seed.ownerId, {
      title: 'Private',
      frequency: 'daily',
    });

    const get = await request(app, 'GET', `/routines/${routine.id}`, seed.outsiderId);
    expect(get.status).toBe(404);

    const patch = await request(
      app,
      'PATCH',
      `/routines/${routine.id}`,
      seed.outsiderId,
      { title: 'Hijack' },
    );
    expect(patch.status).toBe(404);

    const remove = await request(
      app,
      'DELETE',
      `/routines/${routine.id}`,
      seed.outsiderId,
    );
    expect(remove.status).toBe(404);

    const toggle = await request(
      app,
      'POST',
      `/routines/${routine.id}/completions/toggle`,
      seed.outsiderId,
      { date: '2026-11-06' },
    );
    expect(toggle.status).toBe(404);
  });
});

describe('who does a routine and when', () => {
  it('stores weekdays, a person and a time, and rejects outsiders', async () => {
    const routine = await createRoutine(seed.ownerId, {
      title: 'Fetch the kids',
      frequency: 'weekdays',
      assigneeId: seed.memberId,
      timeOfDay: '15:00',
    });
    expect(routine).toMatchObject({
      frequency: 'weekdays',
      dayOfWeek: null,
      assigneeId: seed.memberId,
      timeOfDay: '15:00',
    });

    const outsider = await request(app, 'PATCH', `/routines/${routine.id}`, seed.ownerId, {
      assigneeId: seed.outsiderId,
    });
    expect(outsider.status).toBe(400);
  });
});
