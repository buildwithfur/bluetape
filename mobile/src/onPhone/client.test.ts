import { beforeEach, describe, expect, it } from 'vitest';
import type {
  GroceryItem,
  Page,
  Routine,
  SearchResponse,
  SyncResponse,
  Task,
} from '@bluetape/core/contracts';
import { bringSchema } from '@bluetape/core/contracts/bring';
import type { WikiTarget } from '@bluetape/core/contracts/pages';
import { createPhoneClient } from './client';
import { ALL, countParts, EMPTY, forMember, pickParts, toBring, type PhoneData } from './data';

/** Wednesday, noon in Singapore. */
const NOON = Date.UTC(2026, 11, 30, 4);
const DAY = 86_400_000;
const TODAY = '2026-12-30';

let data: PhoneData;
let now: number;
let ids: number;
const api = createPhoneClient({
  read: () => data,
  write: (next) => {
    data = next;
  },
  newId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
  now: () => now,
  locale: () => 'id',
});

const sync = (date = TODAY, currentDate = TODAY) =>
  api.get<SyncResponse>('/api/v1/sync', {
    query: { date, currentDate, includeUndated: date === currentDate },
  });
const addTask = (title: string, more = {}) =>
  api.post<Task>('/api/v1/tasks', { title, ...more });
const addNote = (title: string, more = {}) =>
  api.post<Page>('/api/v1/pages', { type: 'item', title, content: '', ...more });
const shopping = (currentDate = TODAY) =>
  api.get<GroceryItem[]>('/api/v1/grocery-items', { query: { currentDate } });

beforeEach(() => {
  data = EMPTY;
  now = NOON;
  ids = 0;
});

describe('tasks on this phone', () => {
  it('keeps late work on today, and what was finished today', async () => {
    const late = await addTask('Late', { dueDate: '2026-12-28' });
    await addTask('Any day');
    await addTask('Tomorrow', { dueDate: '2026-12-31' });
    await api.post(`/api/v1/tasks/${late.id}/toggle`);

    const today = await sync();
    expect(today.tasks.map(({ title, status }) => [title, status])).toEqual([
      ['Late', 'done'],
      ['Any day', 'pending'],
    ]);
    expect((await sync('2026-12-31')).tasks.map(({ title }) => title)).toEqual(['Tomorrow']);

    now += DAY;
    const next = await sync('2026-12-31', '2026-12-31');
    expect(next.tasks.map(({ title }) => title)).toEqual(['Any day', 'Tomorrow']);
  });

  it('changes only what is given, and unticks', async () => {
    const task = await addTask(' Bins ', { note: 'Blue one', timeOfDay: '19:00' });
    expect(task).toMatchObject({ title: 'Bins', titleLocale: 'id', noteLocale: 'id' });
    const changed = await api.patch<Task>(`/api/v1/tasks/${task.id}`, { note: null });
    expect(changed).toMatchObject({ title: 'Bins', note: null, timeOfDay: '19:00' });
    await api.post(`/api/v1/tasks/${task.id}/toggle`);
    const undone = await api.post<Task>(`/api/v1/tasks/${task.id}/toggle`);
    expect(undone).toMatchObject({ status: 'pending', completedAt: null });
  });

  it('refuses what the server refuses, and keeps nothing of it', async () => {
    await expect(addTask('  ')).rejects.toMatchObject({ status: 400 });
    await expect(api.get('/api/v1/tasks/none')).rejects.toMatchObject({ status: 404 });
    await expect(api.get('/api/v1/recipes/1')).rejects.toMatchObject({ status: 404 });
    expect(data).toEqual(EMPTY);
  });
});

describe('repeats on this phone', () => {
  const add = (more: object) => api.post<Routine>('/api/v1/routines', { title: 'Mop', ...more });

  it('shows one on its days only, ticked for one day', async () => {
    const mop = await add({ frequency: 'weekly', daysOfWeek: [3, 5] });
    const tick = () =>
      api.post(`/api/v1/routines/${mop.id}/completions/toggle`, { date: TODAY });
    expect(await tick()).toEqual({ isDone: true });
    expect((await sync()).routines).toMatchObject([{ title: 'Mop', isDone: true }]);
    expect((await sync('2026-12-31')).routines).toEqual([]);
    expect((await sync('2027-01-01')).routines).toMatchObject([{ isDone: false }]);
    expect(await tick()).toEqual({ isDone: false });
  });

  it('drops the days when it becomes daily, and leaves today when paused', async () => {
    const mop = await add({ frequency: 'weekly', daysOfWeek: [5] });
    const path = `/api/v1/routines/${mop.id}`;
    expect(await api.patch(path, { frequency: 'daily' })).toMatchObject({ daysOfWeek: null });
    expect((await sync()).routines).toHaveLength(1);
    await api.patch(path, { isActive: false });
    expect((await sync()).routines).toEqual([]);
    expect(await api.get('/api/v1/routines', { query: { active: false } })).toHaveLength(1);
    expect(await api.get('/api/v1/routines', { query: { active: true } })).toHaveLength(0);
  });
});

describe('shopping on this phone', () => {
  it('counts, buys, and drops what was bought the day after', async () => {
    const eggs = await api.post<GroceryItem>('/api/v1/grocery-items', { name: 'Eggs' });
    const path = `/api/v1/grocery-items/${eggs.id}`;
    await api.post(`${path}/count`, { delta: -1 });
    expect(await api.post(`${path}/count`, { delta: 1 })).toMatchObject({ count: 2 });
    await api.post(`${path}/bought`);
    expect(await shopping()).toMatchObject([{ status: 'bought' }]);
    now += DAY;
    expect(await shopping('2026-12-31')).toEqual([]);
  });

  it('keeps an item that was unticked while its deletion waited', async () => {
    const eggs = await api.post<GroceryItem>('/api/v1/grocery-items', { name: 'Eggs' });
    const path = `/api/v1/grocery-items/${eggs.id}`;
    await api.delete(`${path}?onlyBought=true`);
    expect(await shopping()).toHaveLength(1);
    await api.delete(path);
    expect(await shopping()).toEqual([]);
  });
});

describe('notes on this phone', () => {
  it('refuses a title that is taken, but not its own', async () => {
    const wifi = await addNote('Wi-Fi');
    await expect(addNote('wi fi')).rejects.toMatchObject({
      status: 409,
      details: { type: 'item' },
    });
    now += 1;
    const saved = await addNote('Wi-Fi', { pageId: wifi.id, content: 'On the router' });
    expect(saved).toMatchObject({ id: wifi.id, createdAt: NOON, updatedAt: NOON + 1 });
    expect(data.pages).toHaveLength(1);
  });

  it('keeps the photo and pin that a save leaves out', async () => {
    const photo = '00000000-0000-4000-8000-00000000aaaa';
    const rule = await addNote('Shoes off', { type: 'rule', photoId: photo, pinnedToToday: true });
    await addNote('Shoes off', { type: 'rule', pageId: rule.id, content: 'Always' });
    expect(data.pages[0]).toMatchObject({ photoId: photo, pinnedToToday: true });
    expect((await sync()).pinnedRules).toHaveLength(1);
  });

  it('finds notes and unfinished tasks, and offers notes to link to', async () => {
    await addNote('Spare keys', { location: 'Hall drawer' });
    await addTask('Tidy the hall');
    const found = await api.get<SearchResponse>('/api/v1/search', { query: { q: 'HALL' } });
    expect(found.items).toHaveLength(1);
    expect(found.tasks).toHaveLength(1);
    const targets = await api.get<WikiTarget[]>('/api/v1/wiki/targets');
    expect(targets).toMatchObject([{ title: 'Spare keys', photo: null }]);
  });
});

describe('bringing it to a family', () => {
  const photo = '00000000-0000-4000-8000-00000000aaaa';
  const gone = '00000000-0000-4000-8000-00000000bbbb';
  const there = '00000000-0000-4000-8000-00000000cccc';

  beforeEach(async () => {
    await addTask('Bins');
    const done = await addTask('Done');
    await api.post(`/api/v1/tasks/${done.id}/toggle`);
    const mop = await api.post<Routine>('/api/v1/routines', { title: 'Mop', frequency: 'daily' });
    await api.post(`/api/v1/routines/${mop.id}/completions/toggle`, { date: TODAY });
    await api.post('/api/v1/grocery-items', { name: 'Eggs', count: 3 });
    await api.put('/api/v1/item-photos', { name: 'Eggs', photoId: photo, thumbnailPhotoId: gone });
    await addNote('Wi-Fi', { photoId: gone, thumbnailPhotoId: photo });
    await addNote('Shoes off', { type: 'rule' });
  });

  it('makes what the server takes, without photos that are gone', () => {
    const input = toBring(data, (id) => (id === photo ? there : null));
    expect(bringSchema.parse(input)).toEqual(input);
    expect(input.routines[0]?.doneOn).toEqual([TODAY]);
    expect(input.shopping[0]).toMatchObject({ name: 'Eggs', count: 3 });
    expect(input.itemPhotos).toMatchObject([{ photoId: there, thumbnailPhotoId: null }]);
    expect(input.pages[0]).toMatchObject({ photoId: null, thumbnailPhotoId: there });
  });

  it('counts what is open, and leaves out what was not picked or not allowed', () => {
    expect(countParts(data)).toEqual({ tasks: 2, shopping: 1, notes: 2 });
    expect(countParts(forMember(data))).toEqual({ tasks: 1, shopping: 1, notes: 1 });
    const some = pickParts(data, { ...ALL, shopping: false });
    expect(countParts(some)).toEqual({ tasks: 2, shopping: 0, notes: 2 });
    expect(some.itemPhotos).toEqual([]);
  });
});
