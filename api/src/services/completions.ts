import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import type { RoutineCompletionState } from '@bluetape/core/contracts/routines';
import { calendarDateSchema } from '@bluetape/core/contracts/today';
import type { Database } from '../db/client.js';
import { routineCompletions, routines } from '../db/schema.js';
import { AppError } from '../lib/errors.js';
import { assertFamily, requireMember } from './permissions.js';

/** Rejects malformed and non-existent calendar dates with a 400. */
function requireCalendarDate(date: string): void {
  if (!calendarDateSchema.safeParse(date).success) {
    throw new AppError(
      400,
      'bad_request',
      'date must be a real YYYY-MM-DD calendar date',
    );
  }
}

async function loadRoutineFamily(
  db: Database,
  familyId: string,
  routineId: string,
): Promise<void> {
  const [routine] = await db
    .select({ familyId: routines.familyId })
    .from(routines)
    .where(eq(routines.id, routineId))
    .limit(1);

  if (!routine) {
    throw new AppError(404, 'not_found', 'Routine not found');
  }
  assertFamily(routine.familyId, familyId);
}

/** Completion state for one routine on one Singapore calendar date. */
export async function isRoutineDone(
  db: Database,
  userId: string,
  familyId: string,
  routineId: string,
  date: string,
): Promise<RoutineCompletionState> {
  requireCalendarDate(date);
  await loadRoutineFamily(db, familyId, routineId);
  await requireMember(db, familyId, userId);

  const [completion] = await db
    .select({ id: routineCompletions.id })
    .from(routineCompletions)
    .where(
      and(
        eq(routineCompletions.routineId, routineId),
        eq(routineCompletions.date, date),
      ),
    )
    .limit(1);

  return { isDone: completion !== undefined };
}

/**
 * Inserts a completion when absent and removes it when present. The unique
 * `(routine_id, date)` index keeps concurrent toggles from double-inserting;
 * the returned state always reflects what this call wrote.
 */
export async function toggleRoutineCompletion(
  db: Database,
  userId: string,
  familyId: string,
  routineId: string,
  date: string,
): Promise<RoutineCompletionState> {
  requireCalendarDate(date);
  await loadRoutineFamily(db, familyId, routineId);
  await requireMember(db, familyId, userId);

  const [existing] = await db
    .select({ id: routineCompletions.id })
    .from(routineCompletions)
    .where(
      and(
        eq(routineCompletions.routineId, routineId),
        eq(routineCompletions.date, date),
      ),
    )
    .limit(1);

  if (existing) {
    await db
      .delete(routineCompletions)
      .where(eq(routineCompletions.id, existing.id));
    return { isDone: false };
  }

  await db
    .insert(routineCompletions)
    .values({
      id: randomUUID(),
      familyId,
      routineId,
      date,
      completedBy: userId,
    })
    .onConflictDoNothing();

  return { isDone: true };
}
