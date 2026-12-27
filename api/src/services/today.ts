import { and, asc, desc, eq, gt, gte, isNull, lt, lte, or } from 'drizzle-orm';
import type {
  GroceryItem,
  Page,
  Routine,
  SyncQuery,
  SyncResponse,
  SyncRoutine,
  Task,
  UpcomingItem,
} from '@bluetape/core/contracts/today';
import { isDueOn, nextDueDate, type Schedule } from '@bluetape/core/schedule';
import type { Database } from '../db/client.js';
import {
  groceryItems,
  pages,
  routineCompletions,
  routines,
  tasks,
} from '../db/schema.js';
import { AppError } from '../lib/errors.js';
import {
  addCalendarDays,
  singaporeDayBounds,
  singaporeToday,
} from '../lib/date.js';
import { featuresFor } from '../lib/features.js';
import {
  requireMember,
  requireProfile,
  type MemberContext,
  type ProfileRow,
} from './permissions.js';

export interface ActiveFamily {
  profile: ProfileRow;
  familyId: string;
  member: MemberContext;
}

/**
 * Resolves the caller's active family from their profile. The family is never
 * read from a request body; `requireMember` still enforces membership, so a
 * stale `currentFamilyId` (or a family the user left) is a 404.
 */
export async function requireActiveFamily(
  db: Database,
  userId: string,
): Promise<ActiveFamily> {
  const profile = await requireProfile(db, userId);
  const familyId = profile.currentFamilyId;
  if (!familyId) {
    throw new AppError(404, 'not_found', 'No active family');
  }
  const member = await requireMember(db, familyId, userId);
  return { profile, familyId, member };
}

// ─── Row → DTO mappers (shared with search) ─────────────────────────

export function toRoutineDto(row: typeof routines.$inferSelect): Routine {
  return {
    id: row.id,
    familyId: row.familyId,
    title: row.title,
    titleLocale: row.titleLocale,
    description: row.description,
    descriptionLocale: row.descriptionLocale,
    frequency: row.frequency as Routine['frequency'],
    dayOfWeek: row.dayOfWeek,
    daysOfWeek: row.daysOfWeek,
    dayOfMonth: row.dayOfMonth,
    pageId: row.pageId,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    createdBy: row.createdBy,
    assigneeId: row.assigneeId,
    timeOfDay: row.timeOfDay,
  };
}

export function toTaskDto(row: typeof tasks.$inferSelect): Task {
  return {
    id: row.id,
    familyId: row.familyId,
    title: row.title,
    titleLocale: row.titleLocale,
    note: row.note,
    noteLocale: row.noteLocale,
    status: row.status as Task['status'],
    dueDate: row.dueDate,
    assigneeId: row.assigneeId,
    timeOfDay: row.timeOfDay,
    createdBy: row.createdBy,
    completedAt: row.completedAt,
    createdAt: row.createdAt,
  };
}

export function toPageDto(row: typeof pages.$inferSelect): Page {
  return {
    id: row.id,
    familyId: row.familyId,
    title: row.title,
    titleLocale: row.titleLocale,
    slug: row.slug,
    type: row.type as Page['type'],
    content: row.content,
    contentLocale: row.contentLocale,
    location: row.location,
    locationLocale: row.locationLocale,
    photoId: row.photoId,
    thumbnailPhotoId: row.thumbnailPhotoId,
    pinnedToToday: row.pinnedToToday,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    updatedAt: row.updatedAt,
  };
}

export function toGroceryItemDto(
  row: typeof groceryItems.$inferSelect,
): GroceryItem {
  return {
    id: row.id,
    familyId: row.familyId,
    name: row.name,
    nameLocale: row.nameLocale,
    count: row.count,
    quantity: row.quantity,
    status: row.status as GroceryItem['status'],
    addedBy: row.addedBy,
    boughtAt: row.boughtAt,
    boughtBy: row.boughtBy,
    createdAt: row.createdAt,
  };
}

/** The columns are plain text and integers; the contract narrows them. */
function scheduleOf(row: typeof routines.$inferSelect): Schedule {
  return {
    frequency: row.frequency as Routine['frequency'],
    daysOfWeek: row.daysOfWeek,
    dayOfMonth: row.dayOfMonth,
  };
}

// ─── /sync ──────────────────────────────────────────────────────────

/**
 * The Today aggregate: everything the daily surface needs in one response.
 * `date` is the day being viewed; `currentDate` is the real Singapore day and
 * drives the "completed/bought today" windows (defaults to `date`).
 */
export async function getSync(
  db: Database,
  userId: string,
  query: SyncQuery,
): Promise<SyncResponse> {
  const { profile, familyId, member } = await requireActiveFamily(db, userId);

  const date = query.date ?? singaporeToday();
  const currentDate = query.currentDate ?? date;
  const includeUndated = query.includeUndated ?? false;

  const completedDay = singaporeDayBounds(currentDate);
  const shoppingDay = singaporeDayBounds(date);

  const [activeRoutines, dateCompletions, dueTasks, undatedTasks, completedTasks, pinnedRules, pendingShopping, boughtShopping] =
    await Promise.all([
      db
        .select()
        .from(routines)
        .where(
          and(eq(routines.familyId, familyId), eq(routines.isActive, true)),
        ),
      db
        .select()
        .from(routineCompletions)
        .where(
          and(
            eq(routineCompletions.familyId, familyId),
            eq(routineCompletions.date, date),
          ),
        ),
      db
        .select()
        .from(tasks)
        .where(
          and(
            eq(tasks.familyId, familyId),
            eq(tasks.status, 'pending'),
            // Unfinished work stays on Today until it is done.
            includeUndated ? lte(tasks.dueDate, date) : eq(tasks.dueDate, date),
          ),
        ),
      includeUndated
        ? db
            .select()
            .from(tasks)
            .where(
              and(
                eq(tasks.familyId, familyId),
                eq(tasks.status, 'pending'),
                isNull(tasks.dueDate),
              ),
            )
        : Promise.resolve([]),
      db
        .select()
        .from(tasks)
        .where(
          and(
            eq(tasks.familyId, familyId),
            eq(tasks.status, 'done'),
            // A finished task stays on its own day; late work also shows on
            // the day it was finished.
            or(
              eq(tasks.dueDate, date),
              and(
                gte(tasks.completedAt, completedDay.start),
                lt(tasks.completedAt, completedDay.end),
              ),
            ),
          ),
        ),
      db
        .select()
        .from(pages)
        .where(
          and(
            eq(pages.familyId, familyId),
            eq(pages.type, 'rule'),
            eq(pages.pinnedToToday, true),
          ),
        )
        .orderBy(desc(pages.updatedAt)),
      db
        .select()
        .from(groceryItems)
        .where(
          and(
            eq(groceryItems.familyId, familyId),
            eq(groceryItems.status, 'pending'),
          ),
        ),
      db
        .select()
        .from(groceryItems)
        .where(
          and(
            eq(groceryItems.familyId, familyId),
            eq(groceryItems.status, 'bought'),
            gte(groceryItems.boughtAt, shoppingDay.start),
            lt(groceryItems.boughtAt, shoppingDay.end),
          ),
        ),
    ]);

  const completionByRoutine = new Map(
    dateCompletions.map((completion) => [completion.routineId, completion]),
  );

  const dueRoutines: SyncRoutine[] = activeRoutines
    .filter((routine) => isDueOn(scheduleOf(routine), date))
    .sort(
      (a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title),
    )
    .map((routine) => {
      const completion = completionByRoutine.get(routine.id);
      return {
        ...toRoutineDto(routine),
        isDone: completion !== undefined,
        completedBy: completion?.completedBy ?? null,
      };
    });

  const belongsOnDate = (task: typeof tasks.$inferSelect): boolean =>
    task.dueDate === date ||
    (includeUndated && (task.dueDate === null || task.dueDate < date));

  const todayTasks = [
    ...dueTasks,
    ...undatedTasks,
    ...completedTasks.filter(belongsOnDate),
  ]
    .sort((a, b) => a.createdAt - b.createdAt)
    .map(toTaskDto);

  const shopping = [...pendingShopping, ...boughtShopping]
    .sort((a, b) => a.createdAt - b.createdAt)
    .map(toGroceryItemDto);

  return {
    date,
    profile: {
      id: profile.id,
      userId: profile.userId,
      displayName: profile.displayName,
      locale: profile.locale,
      timezone: profile.timezone,
      currentFamilyId: profile.currentFamilyId,
      autoTranslateEnabled: profile.autoTranslateEnabled,
      aiConsent: profile.aiConsentAt !== null,
      username: profile.username,
    },
    family: { id: member.family.id, name: member.family.name },
    role: member.role,
    features: featuresFor(userId),
    routines: dueRoutines,
    tasks: todayTasks,
    completions: dateCompletions.map((completion) => ({
      id: completion.id,
      familyId: completion.familyId,
      routineId: completion.routineId,
      date: completion.date,
      completedBy: completion.completedBy,
    })),
    pinnedRules: pinnedRules.map(toPageDto),
    shopping,
  };
}

// ─── /today/upcoming ────────────────────────────────────────────────

/**
 * Next occurrence of each active routine plus future-dated pending tasks,
 * strictly after `afterDate`, sorted by date.
 */
export async function getUpcoming(
  db: Database,
  userId: string,
  afterDateInput?: string,
): Promise<UpcomingItem[]> {
  const { familyId } = await requireActiveFamily(db, userId);
  const afterDate = afterDateInput ?? singaporeToday();

  const [activeRoutines, futureTasks] = await Promise.all([
    db
      .select()
      .from(routines)
      .where(and(eq(routines.familyId, familyId), eq(routines.isActive, true))),
    db
      .select()
      .from(tasks)
      .where(
        and(
          eq(tasks.familyId, familyId),
          eq(tasks.status, 'pending'),
          gt(tasks.dueDate, afterDate),
        ),
      )
      .orderBy(asc(tasks.dueDate), asc(tasks.createdAt)),
  ]);

  const items: UpcomingItem[] = [];

  for (const routine of activeRoutines) {
    const next = nextDueDate(scheduleOf(routine), addCalendarDays(afterDate, 1));
    if (!next) continue;
    items.push({
      kind: 'routine',
      date: next,
      routineId: routine.id,
      title: routine.title,
      frequency: routine.frequency as Routine['frequency'],
      dayOfWeek: routine.dayOfWeek,
      daysOfWeek: routine.daysOfWeek,
      dayOfMonth: routine.dayOfMonth,
      pageId: routine.pageId,
      sortOrder: routine.sortOrder,
    });
  }

  for (const task of futureTasks) {
    if (!task.dueDate) continue;
    items.push({
      kind: 'task',
      date: task.dueDate,
      taskId: task.id,
      title: task.title,
      createdBy: task.createdBy,
    });
  }

  return items.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.kind !== b.kind) return a.kind === 'routine' ? -1 : 1;
    if (a.kind === 'routine' && b.kind === 'routine') {
      return a.sortOrder - b.sortOrder || a.title.localeCompare(b.title);
    }
    return a.title.localeCompare(b.title);
  });
}
