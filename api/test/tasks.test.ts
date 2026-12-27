import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Task } from '@bluetape/core/contracts/tasks';
import { createTaskRoutes } from '../src/routes/tasks.js';
import { createSyncRoutes } from '../src/routes/today.js';
import { removeMember } from '../src/services/families.js';
import { createTestDatabase, type TestDatabase } from './helpers/db.js';
import {
  addPlainMember,
  bodyOf,
  createTestApp,
  request,
  seedFamily,
  type FamilySetup,
} from './helpers/domain.js';

let testDb: TestDatabase;
let app: ReturnType<typeof createTestApp>;
let seed: FamilySetup;
const otherMemberId = 'l3_other_member';

beforeAll(async () => {
  testDb = await createTestDatabase();
  app = createTestApp((routes) => {
    routes.route('/tasks', createTaskRoutes(testDb.db));
    routes.route('/', createSyncRoutes(testDb.db));
  });
});

beforeEach(async () => {
  await testDb.reset();
  seed = await seedFamily(testDb.db);
  await addPlainMember(testDb.db, seed.familyId, otherMemberId);
});

afterAll(async () => {
  await testDb.close();
});

async function addTask(
  userId: string,
  body: Record<string, unknown>,
): Promise<Task> {
  const response = await request(app, 'POST', '/tasks', userId, body);
  expect(response.status).toBe(201);
  return bodyOf<Task>(response);
}

describe('task creation and reading', () => {
  it('lets any member add a task and validates the title', async () => {
    const task = await addTask(seed.memberId, {
      title: 'Restock pantry',
      dueDate: '2026-11-06',
    });
    expect(task.title).toBe('Restock pantry');
    expect(task.status).toBe('pending');
    expect(task.createdBy).toBe(seed.memberId);
    expect(task.completedAt).toBeNull();
    expect(task.dueDate).toBe('2026-11-06');

    const blank = await request(app, 'POST', '/tasks', seed.memberId, {
      title: '   ',
    });
    expect(blank.status).toBe(400);

    const badDate = await request(app, 'POST', '/tasks', seed.memberId, {
      title: 'Bad date',
      dueDate: '2026-02-31',
    });
    expect(badDate.status).toBe(400);
  });

  it('keeps a note given when adding, and treats a blank one as none', async () => {
    const noted = await addTask(seed.memberId, {
      title: 'Change the bedsheets',
      note: ' Kids’ room first\nWhite sheets alone ',
    });
    const blank = await addTask(seed.memberId, { title: 'Mop', note: '  ' });
    expect(noted.note).toBe('Kids’ room first\nWhite sheets alone');
    expect(blank.note).toBeNull();
  });

  it('filters by status, and by due-date scope', async () => {
    const dueToday = await addTask(seed.memberId, {
      title: 'Due today',
      dueDate: '2026-11-06',
    });
    const undated = await addTask(seed.memberId, { title: 'Undated' });
    const upcoming = await addTask(seed.memberId, {
      title: 'Upcoming',
      dueDate: '2026-11-20',
    });
    const done = await addTask(seed.memberId, {
      title: 'Done today',
      dueDate: '2026-11-06',
    });
    await request(app, 'POST', `/tasks/${done.id}/toggle`, seed.memberId);

    const doneList = await request(app, 'GET', '/tasks?status=done', seed.memberId);
    const doneBody = await bodyOf<Task[]>(doneList);
    expect(doneBody.map((task) => task.id)).toEqual([done.id]);

    const todayList = await request(
      app,
      'GET',
      '/tasks?scope=today&date=2026-11-06&status=pending',
      seed.memberId,
    );
    const todayIds = (await bodyOf<Task[]>(todayList)).map((task) => task.id);
    expect(todayIds.sort()).toEqual([dueToday.id, undated.id].sort());

    const upcomingList = await request(
      app,
      'GET',
      '/tasks?scope=upcoming&date=2026-11-06',
      seed.memberId,
    );
    const upcomingIds = (await bodyOf<Task[]>(upcomingList)).map((task) => task.id);
    expect(upcomingIds).toEqual([upcoming.id]);
  });
});

describe('task completion', () => {
  it('toggles pending ↔ done and clears completedAt on the way back', async () => {
    const task = await addTask(seed.memberId, { title: 'Boil water' });

    const done = await request(
      app,
      'POST',
      `/tasks/${task.id}/toggle`,
      seed.memberId,
    );
    const doneTask = await bodyOf<Task>(done);
    expect(doneTask.status).toBe('done');
    expect(doneTask.completedAt).toBeTypeOf('number');

    const pending = await request(
      app,
      'POST',
      `/tasks/${task.id}/toggle`,
      seed.memberId,
    );
    const pendingTask = await bodyOf<Task>(pending);
    expect(pendingTask.status).toBe('pending');
    expect(pendingTask.completedAt).toBeNull();
  });
});

describe('task edit and delete permissions', () => {
  it('lets only admins and owners edit a task, its day included', async () => {
    const task = await addTask(seed.memberId, {
      title: 'Original',
      dueDate: '2026-11-08',
    });

    const memberEdit = await request(
      app,
      'PATCH',
      `/tasks/${task.id}`,
      seed.memberId,
      { title: 'Hijacked', note: 'No' },
    );
    expect(memberEdit.status).toBe(403);

    const adminEdit = await request(
      app,
      'PATCH',
      `/tasks/${task.id}`,
      seed.adminId,
      { title: 'Refined', note: 'Use the blue cloth', dueDate: '2026-11-09' },
    );
    expect(adminEdit.status).toBe(200);
    const edited = await bodyOf<Task>(adminEdit);
    expect(edited.title).toBe('Refined');
    expect(edited.note).toBe('Use the blue cloth');
    expect(edited.dueDate).toBe('2026-11-09');
  });

  it('lets the creator delete, blocks non-creator members, and admits admins/owners', async () => {
    const own = await addTask(seed.memberId, { title: 'Own task' });
    const ownDelete = await request(
      app,
      'DELETE',
      `/tasks/${own.id}`,
      seed.memberId,
    );
    expect(ownDelete.status).toBe(204);

    const foreign = await addTask(seed.memberId, { title: 'Not yours' });
    const otherDelete = await request(
      app,
      'DELETE',
      `/tasks/${foreign.id}`,
      otherMemberId,
    );
    expect(otherDelete.status).toBe(403);

    const adminDelete = await request(
      app,
      'DELETE',
      `/tasks/${foreign.id}`,
      seed.adminId,
    );
    expect(adminDelete.status).toBe(204);

    const ownerTask = await addTask(seed.memberId, { title: 'Owner deletes' });
    const ownerDelete = await request(
      app,
      'DELETE',
      `/tasks/${ownerTask.id}`,
      seed.ownerId,
    );
    expect(ownerDelete.status).toBe(204);
  });
});

describe('task family scoping', () => {
  it('returns 404 for every by-ID task route from another family', async () => {
    const task = await addTask(seed.memberId, { title: 'Private task' });

    const get = await request(app, 'GET', `/tasks/${task.id}`, seed.outsiderId);
    expect(get.status).toBe(404);

    const patch = await request(
      app,
      'PATCH',
      `/tasks/${task.id}`,
      seed.outsiderId,
      { title: 'Hijack' },
    );
    expect(patch.status).toBe(404);

    const toggle = await request(
      app,
      'POST',
      `/tasks/${task.id}/toggle`,
      seed.outsiderId,
    );
    expect(toggle.status).toBe(404);

    const remove = await request(
      app,
      'DELETE',
      `/tasks/${task.id}`,
      seed.outsiderId,
    );
    expect(remove.status).toBe(404);
  });
});

describe('who does a task and when', () => {
  it('stores a person and a time, and lets an admin change them', async () => {
    const task = await addTask(seed.memberId, {
      title: 'Fetch the kids',
      assigneeId: otherMemberId,
      timeOfDay: '15:00',
    });
    expect(task).toMatchObject({ assigneeId: otherMemberId, timeOfDay: '15:00' });

    const edit = await request(app, 'PATCH', `/tasks/${task.id}`, seed.adminId, {
      assigneeId: null,
      timeOfDay: null,
    });
    expect(await bodyOf<Task>(edit)).toMatchObject({
      title: 'Fetch the kids',
      assigneeId: null,
      timeOfDay: null,
    });
  });

  it('shows a timed task on the Today of the person doing it, who can tick it off', async () => {
    const dueDate = '2026-12-27';
    const { id } = await addTask(seed.ownerId, {
      title: 'Thaw the chicken',
      assigneeId: otherMemberId,
      timeOfDay: '15:00',
      dueDate,
    });
    const onToday = async () => {
      const response = await request(app, 'GET', `/sync?date=${dueDate}&includeUndated=true`, otherMemberId);
      expect(response.status).toBe(200);
      return (await bodyOf<{ tasks: Task[] }>(response)).tasks.find((task) => task.id === id);
    };
    expect(await onToday()).toMatchObject({
      assigneeId: otherMemberId,
      timeOfDay: '15:00',
      status: 'pending',
    });

    const toggled = await request(app, 'POST', `/tasks/${id}/toggle`, otherMemberId);
    expect(toggled.status).toBe(200);
    expect((await bodyOf<Task>(toggled)).status).toBe('done');
  });

  it('defaults to anyone, at any time', async () => {
    const task = await addTask(seed.memberId, { title: 'Clean the blinds' });
    expect(task).toMatchObject({ assigneeId: null, timeOfDay: null });
  });

  it('rejects people outside the family and impossible times', async () => {
    const outsider = await request(app, 'POST', '/tasks', seed.memberId, {
      title: 'Not theirs',
      assigneeId: seed.outsiderId,
    });
    expect(outsider.status).toBe(400);

    const task = await addTask(seed.memberId, { title: 'Ours' });
    const reassign = await request(app, 'PATCH', `/tasks/${task.id}`, seed.adminId, {
      assigneeId: seed.outsiderId,
    });
    expect(reassign.status).toBe(400);

    const badTime = await request(app, 'POST', '/tasks', seed.memberId, {
      title: 'Bad time',
      timeOfDay: '24:00',
    });
    expect(badTime.status).toBe(400);
  });

  it('hands tasks back to anyone when the person is removed', async () => {
    const task = await addTask(seed.memberId, {
      title: 'Water the plants',
      assigneeId: otherMemberId,
    });
    await removeMember(testDb.db, seed.familyId, seed.ownerId, otherMemberId);

    const after = await request(app, 'GET', `/tasks/${task.id}`, seed.memberId);
    expect((await bodyOf<Task>(after)).assigneeId).toBeNull();
  });
});
