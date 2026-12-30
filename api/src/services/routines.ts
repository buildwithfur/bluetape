import { randomUUID } from 'node:crypto';
import { and, eq, max } from 'drizzle-orm';
import type {
  CreateRoutineInput,
  Routine,
  RoutineFrequency,
  UpdateRoutineInput,
} from '@bluetape/core/contracts/routines';
import type { Database } from '../db/client.js';
import { routineCompletions, routines } from '../db/schema.js';
import { AppError } from '../lib/errors.js';
import {
  assertFamily,
  requireAdmin,
  requireAssignee,
  requireMember,
  requireProfile,
} from './permissions.js';
import { reminderColumns } from './reminders.js';
import { toRoutineDto } from './today.js';

type RoutineRow = typeof routines.$inferSelect;

const FREQUENCY_ORDER: Record<RoutineFrequency, number> = {
  daily: 0,
  weekdays: 1,
  weekly: 2,
  monthly: 3,
};

type DayColumns = Pick<RoutineRow, 'dayOfWeek' | 'daysOfWeek' | 'dayOfMonth'>;

/**
 * Keeps only the days that belong to the frequency, so a change of frequency
 * cannot leave a stale day behind, and rejects a schedule that never falls due.
 */
export function dayColumns(
  frequency: RoutineFrequency,
  daysOfWeek: number[] | null,
  dayOfMonth: number | null,
): DayColumns {
  if (frequency === 'weekly') {
    if (!daysOfWeek || daysOfWeek.length === 0) {
      throw new AppError(400, 'bad_request', 'Weekly routines require daysOfWeek');
    }
    const days = [...new Set(daysOfWeek)].sort((a, b) => a - b);
    return { dayOfWeek: days[0], daysOfWeek: days, dayOfMonth: null };
  }
  if (frequency === 'monthly') {
    if (dayOfMonth === null) {
      throw new AppError(400, 'bad_request', 'Monthly routines require dayOfMonth');
    }
    return { dayOfWeek: null, daysOfWeek: null, dayOfMonth };
  }
  return { dayOfWeek: null, daysOfWeek: null, dayOfMonth: null };
}

/** The weekdays a request asks for; undefined when it does not mention them. */
function requestedDays(
  input: Pick<UpdateRoutineInput, 'dayOfWeek' | 'daysOfWeek'>,
): number[] | null | undefined {
  if (input.daysOfWeek !== undefined) return input.daysOfWeek;
  if (input.dayOfWeek === undefined) return undefined;
  return input.dayOfWeek === null ? null : [input.dayOfWeek];
}

async function loadRoutine(
  db: Database,
  familyId: string,
  routineId: string,
): Promise<RoutineRow> {
  const [row] = await db
    .select()
    .from(routines)
    .where(eq(routines.id, routineId))
    .limit(1);
  if (!row) {
    throw new AppError(404, 'not_found', 'Routine not found');
  }
  assertFamily(row.familyId, familyId);
  return row;
}

/** Active routines; readable by every family member. */
export async function listRoutines(
  db: Database,
  userId: string,
  familyId: string,
): Promise<Routine[]> {
  await requireMember(db, familyId, userId);

  const rows = await db
    .select()
    .from(routines)
    .where(and(eq(routines.familyId, familyId), eq(routines.isActive, true)));

  return rows.sort((left, right) => {
    const frequencyDiff =
      FREQUENCY_ORDER[left.frequency as RoutineFrequency] -
      FREQUENCY_ORDER[right.frequency as RoutineFrequency];
    return frequencyDiff !== 0 ? frequencyDiff : left.sortOrder - right.sortOrder;
  }).map(toRoutineDto);
}

/** Every routine, including inactive ones; admin/owner only. */
export async function listAllRoutines(
  db: Database,
  userId: string,
  familyId: string,
): Promise<Routine[]> {
  await requireAdmin(db, familyId, userId);

  const rows = await db
    .select()
    .from(routines)
    .where(eq(routines.familyId, familyId));

  return rows
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map(toRoutineDto);
}

export async function getRoutine(
  db: Database,
  userId: string,
  familyId: string,
  routineId: string,
): Promise<Routine> {
  const row = await loadRoutine(db, familyId, routineId);
  await requireMember(db, familyId, userId);
  return toRoutineDto(row);
}

export async function createRoutine(
  db: Database,
  userId: string,
  familyId: string,
  input: CreateRoutineInput,
): Promise<Routine> {
  await requireAdmin(db, familyId, userId);
  const profile = await requireProfile(db, userId);

  const days = dayColumns(
    input.frequency,
    requestedDays(input) ?? null,
    input.dayOfMonth ?? null,
  );
  await requireAssignee(db, familyId, input.assigneeId);

  let sortOrder = input.sortOrder;
  if (sortOrder === undefined) {
    const [row] = await db
      .select({ highest: max(routines.sortOrder) })
      .from(routines)
      .where(
        and(
          eq(routines.familyId, familyId),
          eq(routines.frequency, input.frequency),
        ),
      );
    sortOrder = (row?.highest ?? -1) + 1;
  }

  const description = input.description ?? null;
  const when = { assigneeId: input.assigneeId ?? null, timeOfDay: input.timeOfDay ?? null };
  const [created] = await db
    .insert(routines)
    .values({
      id: randomUUID(),
      familyId,
      title: input.title,
      titleLocale: profile.locale,
      description,
      descriptionLocale: description === null ? null : profile.locale,
      frequency: input.frequency,
      ...days,
      pageId: input.pageId ?? null,
      sortOrder,
      isActive: input.isActive ?? true,
      createdBy: userId,
      ...when,
      ...reminderColumns(userId, input.reminder ?? null, when),
    })
    .returning();

  return toRoutineDto(created);
}

export async function updateRoutine(
  db: Database,
  userId: string,
  familyId: string,
  routineId: string,
  input: UpdateRoutineInput,
): Promise<Routine> {
  const existing = await loadRoutine(db, familyId, routineId);
  await requireAdmin(db, familyId, userId);
  const profile = await requireProfile(db, userId);

  const frequency = (input.frequency ??
    existing.frequency) as RoutineFrequency;
  const days = requestedDays(input);

  const patch: Partial<typeof routines.$inferInsert> = {
    frequency,
    ...dayColumns(
      frequency,
      days === undefined ? existing.daysOfWeek : days,
      input.dayOfMonth === undefined ? existing.dayOfMonth : input.dayOfMonth,
    ),
  };
  if (input.title !== undefined) {
    patch.title = input.title;
    patch.titleLocale = profile.locale;
  }
  if (input.description !== undefined) {
    patch.description = input.description;
    patch.descriptionLocale =
      input.description === null ? null : profile.locale;
  }
  if (input.pageId !== undefined) {
    patch.pageId = input.pageId;
  }
  if (input.sortOrder !== undefined) {
    patch.sortOrder = input.sortOrder;
  }
  if (input.isActive !== undefined) {
    patch.isActive = input.isActive;
  }
  if (input.assigneeId !== undefined) {
    await requireAssignee(db, familyId, input.assigneeId);
    patch.assigneeId = input.assigneeId;
  }
  if (input.timeOfDay !== undefined) {
    patch.timeOfDay = input.timeOfDay;
  }
  Object.assign(
    patch,
    reminderColumns(
      userId,
      input.reminder === undefined ? (existing.reminder as Routine['reminder']) : input.reminder,
      { ...existing, ...patch },
      existing,
    ),
  );

  const [updated] = await db
    .update(routines)
    .set(patch)
    .where(eq(routines.id, routineId))
    .returning();

  return toRoutineDto(updated);
}

/**
 * Hard-deletes a routine and its completion history. The FK also cascades,
 * but deleting explicitly keeps the behaviour obvious and portable.
 */
export async function removeRoutine(
  db: Database,
  userId: string,
  familyId: string,
  routineId: string,
): Promise<void> {
  await loadRoutine(db, familyId, routineId);
  await requireAdmin(db, familyId, userId);

  await db
    .delete(routineCompletions)
    .where(eq(routineCompletions.routineId, routineId));
  await db.delete(routines).where(eq(routines.id, routineId));
}
