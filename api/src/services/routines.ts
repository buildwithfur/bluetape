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

type RoutineRow = typeof routines.$inferSelect;

const FREQUENCY_ORDER: Record<RoutineFrequency, number> = {
  daily: 0,
  weekdays: 1,
  weekly: 2,
  monthly: 3,
};

function toRoutine(row: RoutineRow): Routine {
  return {
    id: row.id,
    familyId: row.familyId,
    title: row.title,
    titleLocale: row.titleLocale,
    description: row.description,
    descriptionLocale: row.descriptionLocale,
    frequency: row.frequency as RoutineFrequency,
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

/**
 * Enforces the frequency ↔ day invariant on the *merged* schedule so a PATCH
 * that only changes frequency cannot leave a stale day behind.
 */
function validateSchedule(
  frequency: RoutineFrequency,
  dayOfWeek: number | null,
  dayOfMonth: number | null,
): void {
  if (frequency === 'weekly') {
    if (dayOfWeek === null || !Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) {
      throw new AppError(
        400,
        'bad_request',
        'Weekly routines require dayOfWeek between 0 and 6',
      );
    }
  }
  if (frequency === 'monthly') {
    if (
      dayOfMonth === null ||
      !Number.isInteger(dayOfMonth) ||
      dayOfMonth < 1 ||
      dayOfMonth > 31
    ) {
      throw new AppError(
        400,
        'bad_request',
        'Monthly routines require dayOfMonth between 1 and 31',
      );
    }
  }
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
  }).map(toRoutine);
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
    .map(toRoutine);
}

export async function getRoutine(
  db: Database,
  userId: string,
  familyId: string,
  routineId: string,
): Promise<Routine> {
  const row = await loadRoutine(db, familyId, routineId);
  await requireMember(db, familyId, userId);
  return toRoutine(row);
}

export async function createRoutine(
  db: Database,
  userId: string,
  familyId: string,
  input: CreateRoutineInput,
): Promise<Routine> {
  await requireAdmin(db, familyId, userId);
  const profile = await requireProfile(db, userId);

  const dayOfWeek = input.frequency === 'weekly' ? (input.dayOfWeek ?? null) : null;
  const dayOfMonth =
    input.frequency === 'monthly' ? (input.dayOfMonth ?? null) : null;
  validateSchedule(input.frequency, dayOfWeek, dayOfMonth);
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
      dayOfWeek,
      dayOfMonth,
      pageId: input.pageId ?? null,
      sortOrder,
      isActive: input.isActive ?? true,
      createdBy: userId,
      assigneeId: input.assigneeId ?? null,
      timeOfDay: input.timeOfDay ?? null,
    })
    .returning();

  return toRoutine(created);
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
  let dayOfWeek =
    input.dayOfWeek !== undefined ? input.dayOfWeek : existing.dayOfWeek;
  let dayOfMonth =
    input.dayOfMonth !== undefined ? input.dayOfMonth : existing.dayOfMonth;

  if (frequency === 'daily' || frequency === 'weekdays') {
    dayOfWeek = null;
    dayOfMonth = null;
  } else if (frequency === 'weekly') {
    dayOfMonth = null;
  } else {
    dayOfWeek = null;
  }
  validateSchedule(frequency, dayOfWeek, dayOfMonth);

  const patch: Partial<typeof routines.$inferInsert> = {
    frequency,
    dayOfWeek,
    dayOfMonth,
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

  const [updated] = await db
    .update(routines)
    .set(patch)
    .where(eq(routines.id, routineId))
    .returning();

  return toRoutine(updated);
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
