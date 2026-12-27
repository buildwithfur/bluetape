import { and, asc, desc, eq, gt, gte, isNull, lt, lte } from 'drizzle-orm';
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
  calendarParts,
  singaporeDayBounds,
  singaporeToday,
} from '../lib/date.js';
import {
  requireMember,
  requireProfile,
  type MemberContext,
  type ProfileRow,
} from './permissions.js';

/** Maximum forward search for a routine's next occurrence (days). */
const UPCOMING_WINDOW_DAYS = 60;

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

// ─── Scheduling helpers ─────────────────────────────────────────────

function isDueOn(
  frequency: string,
  dayOfWeek: number | null,
  dayOfMonth: number | null,
  target: { dayOfWeek: number; dayOfMonth: number },
): boolean {
  switch (frequency) {
    case 'daily':
      return true;
    case 'weekdays':
      return target.dayOfWeek >= 1 && target.dayOfWeek <= 5;
    case 'weekly':
      return dayOfWeek === target.dayOfWeek;
    case 'monthly':
      return dayOfMonth === target.dayOfMonth;
    default:
      return false;
  }
}

/**
 * Next occurrence of a routine strictly after `afterDate`. Searches up to 60
 * calendar days — enough for every daily/weekly/monthly schedule.
 */
function nextOccurrence(
  frequency: string,
  dayOfWeek: number | null,
  dayOfMonth: number | null,
  afterDate: string,
): string | null {
  for (let offset = 1; offset <= UPCOMING_WINDOW_DAYS; offset += 1) {
    const candidate = addCalendarDays(afterDate, offset);
    if (isDueOn(frequency, dayOfWeek, dayOfMonth, calendarParts(candidate))) {
      return candidate;
    }
  }
  return null;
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

  const target = calendarParts(date);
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
            gte(tasks.completedAt, completedDay.start),
            lt(tasks.completedAt, completedDay.end),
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
    .filter((routine) =>
      isDueOn(routine.frequency, routine.dayOfWeek, routine.dayOfMonth, target),
    )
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
      username: profile.username,
    },
    family: { id: member.family.id, name: member.family.name },
    role: member.role,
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
    const next = nextOccurrence(
      routine.frequency,
      routine.dayOfWeek,
      routine.dayOfMonth,
      afterDate,
    );
    if (!next) continue;
    items.push({
      kind: 'routine',
      date: next,
      routineId: routine.id,
      title: routine.title,
      frequency: routine.frequency as Routine['frequency'],
      dayOfWeek: routine.dayOfWeek,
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
