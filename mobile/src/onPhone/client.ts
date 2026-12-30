import { AppError, type ApiClient, type QueryParams } from '@bluetape/core/api';
import type {
  FamilyMember,
  GroceryItem,
  Page,
  Routine,
  SearchResponse,
  SyncResponse,
  Task,
} from '@bluetape/core/contracts';
import {
  adjustGroceryCountSchema,
  createGroceryItemSchema,
  createGroceryItemsSchema,
  groceryCount,
  grocerySize,
  MAX_GROCERY_COUNT,
  type NewGroceryItem,
} from '@bluetape/core/contracts/grocery';
import { saveItemPhotoSchema, type ItemPhoto } from '@bluetape/core/contracts/itemPhotos';
import { savePageSchema, type WikiTarget } from '@bluetape/core/contracts/pages';
import {
  createRoutineSchema,
  toggleRoutineCompletionSchema,
  updateRoutineSchema,
  type CreateRoutineInput,
} from '@bluetape/core/contracts/routines';
import { createTaskSchema, updateTaskDetailsSchema } from '@bluetape/core/contracts/tasks';
import { itemKey } from '@bluetape/core/items';
import { isDueOn } from '@bluetape/core/schedule';
import {
  buildWikiTargetIndex,
  canonicalizeWikiReferences,
  slugifyTitle,
  visibleText,
  wikiTargetKey,
} from '@bluetape/core/wiki';
import { todayInSingapore } from '../dates';
import { ME, THIS_PHONE, type PhoneData, type PhoneRoutine } from './data';

export interface Phone {
  read: () => PhoneData;
  /** Keeps the new data, or throws and keeps the old. */
  write: (data: PhoneData) => void;
  newId: () => string;
  now: () => number;
  locale: () => string;
}

interface Request {
  /** What the `:id` in the route stands for. */
  id: string;
  body: unknown;
  query: QueryParams;
}
type Answer = (request: Request) => unknown;

const notFound = () => new AppError(404, 'not_found', 'Not found');

interface Schema<T> {
  safeParse: (
    value: unknown,
  ) => { success: true; data: T } | { success: false; error: { issues: unknown } };
}

function parse<T>(schema: Schema<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  throw new AppError(400, 'bad_request', 'Invalid request body', { details: result.error.issues });
}

function find<T extends { id: string }>(rows: T[], id: string): T {
  const row = rows.find((other) => other.id === id);
  if (!row) throw notFound();
  return row;
}

const onDay = (at: number | null, day: string) =>
  at !== null && todayInSingapore(new Date(at)) === day;

const has = (query: string, ...texts: Array<string | null>) =>
  texts.some((text) => text?.toLowerCase().includes(query));

/** Only the days that belong to how often it repeats. */
function daysOf({
  frequency,
  daysOfWeek,
  dayOfMonth,
}: Pick<CreateRoutineInput, 'frequency' | 'daysOfWeek' | 'dayOfMonth'>) {
  const days =
    frequency === 'weekly' && daysOfWeek ? [...new Set(daysOfWeek)].sort((a, b) => a - b) : null;
  return {
    dayOfWeek: days?.[0] ?? null,
    daysOfWeek: days,
    dayOfMonth: frequency === 'monthly' ? (dayOfMonth ?? null) : null,
  };
}

/**
 * Answers what the app asks of the server from what is kept on this phone, so that every screen
 * works the same without an account. It knows tasks, shopping and notes only: no family, meals or AI.
 */
export function createPhoneClient(phone: Phone): ApiClient {
  type Rows = 'tasks' | 'routines' | 'shopping' | 'pages';
  type Row<K extends Rows> = PhoneData[K][number];

  const add = <K extends Rows>(kind: K, ...rows: PhoneData[K]) => {
    const data = phone.read();
    phone.write({ ...data, [kind]: [...data[kind], ...rows] });
  };
  const change = <K extends Rows>(
    kind: K,
    id: string,
    patch: (row: Row<K>) => Partial<Row<K>>,
  ): Row<K> => {
    const data = phone.read();
    const rows: Array<Row<K>> = data[kind];
    const row = find(rows, id);
    const next = { ...row, ...patch(row) };
    phone.write({ ...data, [kind]: rows.map((other) => (other === row ? next : other)) });
    return next;
  };
  const drop = (kind: Rows, id: string) => {
    const data = phone.read();
    find<{ id: string }>(data[kind], id);
    phone.write({ ...data, [kind]: data[kind].filter((row) => row.id !== id) });
  };

  /** Text, and the language it was written in. A blank note is no note. */
  const written = (text: string | null | undefined) =>
    text?.trim() ? ([text.trim(), phone.locale()] as const) : ([null, null] as const);

  const toRoutine = ({ doneOn: _doneOn, ...routine }: PhoneRoutine): Routine => routine;

  const shoppingOn = (day: string): GroceryItem[] =>
    phone
      .read()
      .shopping.filter(({ status, boughtAt }) => status === 'pending' || onDay(boughtAt, day))
      .sort((a, b) => a.createdAt - b.createdAt);

  const newItem = (name: string, count: number, after = 0): GroceryItem => ({
    id: phone.newId(),
    familyId: THIS_PHONE,
    name,
    nameLocale: phone.locale(),
    count,
    quantity: null,
    status: 'pending',
    addedBy: ME,
    boughtAt: null,
    boughtBy: null,
    createdAt: phone.now() + after,
  });

  const newestFirst = (pages: Page[]) => [...pages].sort((a, b) => b.updatedAt - a.updatedAt);

  const sync: Answer = ({ query }): SyncResponse => {
    const today = todayInSingapore(new Date(phone.now()));
    const date = String(query.date ?? today);
    const currentDate = String(query.currentDate ?? date);
    const late = query.includeUndated === true;
    const { tasks, routines, pages } = phone.read();
    return {
      date,
      profile: {
        id: ME,
        userId: ME,
        displayName: '',
        locale: phone.locale(),
        timezone: 'Asia/Singapore',
        currentFamilyId: THIS_PHONE,
        autoTranslateEnabled: false,
        aiConsent: false,
        aiConsentVersion: null,
        ageConfirmed: false,
        username: null,
        quietHours: null,
      },
      family: { id: THIS_PHONE, name: '' },
      role: 'owner',
      features: [],
      talk: null,
      routines: routines
        .filter((routine) => routine.isActive && isDueOn(routine, date))
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((routine) => {
          const isDone = routine.doneOn.includes(date);
          return { ...toRoutine(routine), isDone, completedBy: isDone ? ME : null };
        }),
      tasks: tasks
        .filter(({ status, dueDate, completedAt }) => {
          if (dueDate === date) return true;
          // Unfinished work stays on today, and shows there on the day it was finished.
          const isLate = late && (dueDate === null || dueDate < date);
          return isLate && (status === 'pending' || onDay(completedAt, currentDate));
        })
        .sort((a, b) => a.createdAt - b.createdAt),
      completions: [],
      pinnedRules: newestFirst(
        pages.filter(({ type, pinnedToToday }) => type === 'rule' && pinnedToToday),
      ),
      shopping: shoppingOn(date),
    };
  };

  const search: Answer = ({ query }): SearchResponse => {
    const q = String(query.q ?? '').trim();
    const wanted = q.toLowerCase();
    const { tasks, routines, pages } = phone.read();
    const found = newestFirst(
      pages.filter(({ title, content, location }) => has(wanted, title, content, location)),
    );
    return {
      query: q,
      items: found.filter(({ type }) => type === 'item'),
      rules: found.filter(({ type }) => type === 'rule'),
      recipes: [],
      tasks: tasks
        .filter(({ status, title }) => status === 'pending' && has(wanted, title))
        .sort((a, b) => b.createdAt - a.createdAt),
      routines: routines.filter(({ title }) => has(wanted, title)).map(toRoutine),
    };
  };

  const addTask: Answer = ({ body }): Task => {
    const input = parse(createTaskSchema, body);
    const [note, noteLocale] = written(input.note);
    const task: Task = {
      id: phone.newId(),
      familyId: THIS_PHONE,
      title: input.title,
      titleLocale: phone.locale(),
      note,
      noteLocale,
      status: 'pending',
      dueDate: input.dueDate ?? null,
      assigneeId: ME,
      timeOfDay: input.timeOfDay ?? null,
      reminder: null,
      createdBy: ME,
      completedAt: null,
      createdAt: phone.now(),
    };
    add('tasks', task);
    return task;
  };

  const changeTask: Answer = ({ id, body }) => {
    const { title, note, dueDate, timeOfDay } = parse(updateTaskDetailsSchema, body);
    return change('tasks', id, () => {
      const [text, noteLocale] = written(note);
      return {
        ...(title === undefined ? {} : { title, titleLocale: phone.locale() }),
        ...(note === undefined ? {} : { note: text, noteLocale }),
        ...(dueDate === undefined ? {} : { dueDate }),
        ...(timeOfDay === undefined ? {} : { timeOfDay }),
      };
    });
  };

  const addRoutine: Answer = ({ body }): Routine => {
    const input = parse(createRoutineSchema, body);
    const [description, descriptionLocale] = written(input.description);
    const last = Math.max(-1, ...phone.read().routines.map(({ sortOrder }) => sortOrder));
    const routine: PhoneRoutine = {
      id: phone.newId(),
      familyId: THIS_PHONE,
      title: input.title,
      titleLocale: phone.locale(),
      description,
      descriptionLocale,
      frequency: input.frequency,
      ...daysOf(input),
      pageId: null,
      sortOrder: last + 1,
      isActive: input.isActive ?? true,
      createdBy: ME,
      assigneeId: ME,
      timeOfDay: input.timeOfDay ?? null,
      reminder: null,
      doneOn: [],
    };
    add('routines', routine);
    return toRoutine(routine);
  };

  const changeRoutine: Answer = ({ id, body }) => {
    const { title, description, timeOfDay, isActive, ...days } = parse(updateRoutineSchema, body);
    const saved = change('routines', id, (routine) => {
      const [text, descriptionLocale] = written(description);
      const frequency = days.frequency ?? routine.frequency;
      return {
        ...(title === undefined ? {} : { title, titleLocale: phone.locale() }),
        ...(description === undefined ? {} : { description: text, descriptionLocale }),
        ...(timeOfDay === undefined ? {} : { timeOfDay }),
        ...(isActive === undefined ? {} : { isActive }),
        frequency,
        ...daysOf({
          frequency,
          daysOfWeek: days.daysOfWeek ?? routine.daysOfWeek,
          dayOfMonth: days.dayOfMonth ?? routine.dayOfMonth,
        }),
      };
    });
    return toRoutine(saved);
  };

  const savePage: Answer = ({ body }): Page => {
    const input = parse(savePageSchema, body);
    const { pages } = phone.read();
    const before = input.pageId ? find(pages, input.pageId) : null;
    const slug = slugifyTitle(input.title);
    if (!slug) throw new AppError(400, 'bad_request', 'Title has no letters');
    const taken = pages.find((page) => page.slug === slug && page !== before);
    if (taken) {
      throw new AppError(409, 'conflict', 'That title is taken', { details: { type: taken.type } });
    }

    const now = phone.now();
    const location = input.location === undefined ? (before?.location ?? null) : input.location;
    // Text that did not change keeps the language it was written in.
    const localeOf = (field: 'title' | 'content' | 'location', text: string | null) =>
      before && before[field] === text ? before[`${field}Locale`] : phone.locale();
    const id = before?.id ?? phone.newId();
    const index = buildWikiTargetIndex([
      ...pages.filter((page) => page !== before),
      { id, title: input.title, slug, type: input.type },
    ]);
    const content = canonicalizeWikiReferences(input.content, index);
    const page: Page = {
      id,
      familyId: THIS_PHONE,
      title: input.title,
      titleLocale: localeOf('title', input.title),
      slug,
      type: input.type,
      content,
      contentLocale: localeOf('content', content),
      location: location || null,
      locationLocale: location ? localeOf('location', location) : null,
      photoId: input.photoId === undefined ? (before?.photoId ?? null) : input.photoId,
      thumbnailPhotoId:
        input.thumbnailPhotoId === undefined
          ? (before?.thumbnailPhotoId ?? null)
          : input.thumbnailPhotoId,
      pinnedToToday:
        input.type === 'rule' ? (input.pinnedToToday ?? before?.pinnedToToday ?? null) : null,
      createdBy: ME,
      createdAt: before?.createdAt ?? now,
      updatedBy: ME,
      updatedAt: now,
    };
    if (before) change('pages', id, () => page);
    else add('pages', page);
    return page;
  };

  const linkTargets: Answer = (): WikiTarget[] =>
    [...phone.read().pages]
      .sort((a, b) => a.title.localeCompare(b.title))
      .map(({ id, title, slug, type, photoId, thumbnailPhotoId }) => {
        const fileId = thumbnailPhotoId ?? photoId;
        const target = { id, title, slug, type, photo: fileId ? { fileId, url: null } : null };
        return { key: wikiTargetKey(target), ...target };
      });

  const addItems: Answer = ({ body }): GroceryItem[] => {
    const sameName = (name: string) => visibleText(name).trim().toLowerCase();
    const seen = new Set(
      phone
        .read()
        .shopping.filter(({ status }) => status === 'pending')
        .map(({ name }) => sameName(name)),
    );
    const items: NewGroceryItem[] = parse(createGroceryItemsSchema, body).items;
    const added = items
      .filter(({ name }) => !seen.has(sameName(name)) && seen.add(sameName(name)))
      .map(({ name, count }, index) => newItem(name, count ?? 1, index));
    add('shopping', ...added);
    return added;
  };

  const saveItemPhoto: Answer = ({ body }): ItemPhoto => {
    const { name, ...photo } = parse(saveItemPhotoSchema, body);
    const saved = { item: itemKey(name), ...photo };
    const data = phone.read();
    phone.write({
      ...data,
      itemPhotos: [...data.itemPhotos.filter(({ item }) => item !== saved.item), saved],
    });
    return saved;
  };

  const me = (): FamilyMember[] => [
    {
      id: ME,
      familyId: THIS_PHONE,
      userId: ME,
      role: 'owner',
      displayName: '',
      joinedAt: 0,
      invitedBy: null,
      username: null,
      locale: phone.locale(),
      canResetPassword: false,
      alwaysRings: false,
      canSetAlwaysRings: false,
      canRing: false,
      isOwner: true,
      you: true,
      waiting: false,
      invited: false,
      settled: true,
    },
  ];

  const routes: Record<string, Answer> = {
    'GET sync': sync,
    'GET search': search,
    'GET families/:id/members': me,

    'GET tasks': ({ query }) =>
      phone.read().tasks.filter(({ status }) => !query.status || status === query.status),
    'GET tasks/:id': ({ id }) => find(phone.read().tasks, id),
    'POST tasks': addTask,
    'PATCH tasks/:id': changeTask,
    'POST tasks/:id/toggle': ({ id }) =>
      change<'tasks'>('tasks', id, ({ status }) =>
        status === 'done'
          ? { status: 'pending', completedAt: null }
          : { status: 'done', completedAt: phone.now() },
      ),
    'DELETE tasks/:id': ({ id }) => drop('tasks', id),

    'GET routines': ({ query }) =>
      phone
        .read()
        .routines.filter(({ isActive }) => isActive || query.active === false)
        .map(toRoutine),
    'GET routines/:id': ({ id }) => toRoutine(find(phone.read().routines, id)),
    'POST routines': addRoutine,
    'PATCH routines/:id': changeRoutine,
    'POST routines/:id/completions/toggle': ({ id, body }) => {
      const { date } = parse(toggleRoutineCompletionSchema, body);
      const { doneOn } = change('routines', id, (routine) => ({
        doneOn: routine.doneOn.includes(date)
          ? routine.doneOn.filter((day) => day !== date)
          : [...routine.doneOn, date],
      }));
      return { isDone: doneOn.includes(date) };
    },
    'DELETE routines/:id': ({ id }) => drop('routines', id),

    'GET grocery-items': ({ query }) =>
      shoppingOn(String(query.currentDate ?? todayInSingapore(new Date(phone.now())))),
    'POST grocery-items': ({ body }) => {
      const { name, count } = parse(createGroceryItemSchema, body);
      const item = newItem(name, count ?? 1);
      add('shopping', item);
      return item;
    },
    'POST grocery-items/batch': addItems,
    'POST grocery-items/:id/bought': ({ id }) =>
      change<'shopping'>('shopping', id, () => ({ status: 'bought', boughtAt: phone.now(), boughtBy: ME })),
    'POST grocery-items/:id/unbought': ({ id }) =>
      change<'shopping'>('shopping', id, () => ({ status: 'pending', boughtAt: null, boughtBy: null })),
    'POST grocery-items/:id/count': ({ id, body }) => {
      const { delta } = parse(adjustGroceryCountSchema, body);
      return change('shopping', id, (item) => ({
        count: Math.min(MAX_GROCERY_COUNT, Math.max(1, groceryCount(item) + delta)),
        quantity: grocerySize(item),
      }));
    },
    'DELETE grocery-items/:id': ({ id, query }) => {
      const onlyBought = query.onlyBought === 'true';
      if (onlyBought && find(phone.read().shopping, id).status !== 'bought') return;
      drop('shopping', id);
    },
    'GET item-photos': () => phone.read().itemPhotos,
    'PUT item-photos': saveItemPhoto,

    'GET pages': ({ query }) =>
      newestFirst(phone.read().pages.filter(({ type }) => !query.type || type === query.type)),
    'GET pages/:id': ({ id }) => find(phone.read().pages, id),
    'POST pages': savePage,
    'DELETE pages/:id': ({ id }) => drop('pages', id),
    'GET wiki/targets': linkTargets,
  };

  async function answer<T>(
    method: string,
    path: string,
    body?: unknown,
    query: QueryParams = {},
  ): Promise<T> {
    const [route = '', search = ''] = path.replace(/^\/api\/v1\//, '').split('?');
    const parts = route.split('/');
    const exact = routes[`${method} ${route}`];
    const respond = exact ?? routes[`${method} ${[parts[0], ':id', ...parts.slice(2)].join('/')}`];
    if (!respond) throw notFound();
    const inPath = search
      .split('&')
      .filter(Boolean)
      .map((pair) => pair.split('=') as [string, string]);
    return respond({
      id: decodeURIComponent(parts[1] ?? ''),
      body: body ?? {},
      query: { ...Object.fromEntries(inPath), ...query },
    }) as T;
  }

  return {
    get: (path, options) => answer('GET', path, undefined, options?.query),
    post: (path, body) => answer('POST', path, body),
    put: (path, body) => answer('PUT', path, body),
    patch: (path, body) => answer('PATCH', path, body),
    delete: (path, options) => answer('DELETE', path, undefined, options?.query),
  };
}
