import { randomUUID } from 'node:crypto';
import { and, eq, gt, inArray, isNotNull, lte, or, sql } from 'drizzle-orm';
import type { Reminder } from '@bluetape/core/contracts/today';
import { isDueOn } from '@bluetape/core/schedule';
import { visibleText } from '@bluetape/core/wiki';
import type { Database } from '../db/client.js';
import {
  alarms,
  familyMembers,
  routineCompletions,
  routines,
  tasks,
  userProfiles,
} from '../db/schema.js';
import { AGAIN_FOR_MS, alarmKind, instantOf, PLAN_AHEAD_MS } from '../lib/alarmRules.js';
import { addCalendarDays, singaporeToday } from '../lib/date.js';
import { scheduleOf } from './today.js';

export type AlarmRow = typeof alarms.$inferSelect;

/** An alarm as the work it comes from says it should be. */
type Wanted = Pick<
  AlarmRow,
  | 'familyId'
  | 'userId'
  | 'taskId'
  | 'routineId'
  | 'date'
  | 'title'
  | 'kind'
  | 'ringAt'
  | 'again'
  | 'setBy'
  | 'doneAt'
> & { state: 'on' | 'done' };

const keyOf = (row: Pick<AlarmRow, 'taskId' | 'routineId' | 'date' | 'userId'>) =>
  [row.taskId ?? row.routineId, row.date, row.userId].join(' ');

/** What the family's work asks for from yesterday on. `userId` looks at one person only. */
async function wantedAlarms(db: Database, now: number, userId?: string): Promise<Wanted[]> {
  const dates = [-1, 0, 1, 2].map((days) => addCalendarDays(singaporeToday(now), days));
  const memberOf = (table: typeof tasks | typeof routines) =>
    and(eq(familyMembers.familyId, table.familyId), eq(familyMembers.userId, table.assigneeId));
  const reminds = (table: typeof tasks | typeof routines) =>
    and(
      isNotNull(table.reminder),
      isNotNull(table.timeOfDay),
      userId ? eq(table.assigneeId, userId) : undefined,
    );

  const [taskRows, routineRows] = await Promise.all([
    db
      .select({ work: tasks, member: familyMembers, quietHours: userProfiles.quietHours })
      .from(tasks)
      .innerJoin(familyMembers, memberOf(tasks))
      .leftJoin(userProfiles, eq(userProfiles.userId, familyMembers.userId))
      .where(and(reminds(tasks), inArray(tasks.dueDate, dates))),
    db
      .select({ work: routines, member: familyMembers, quietHours: userProfiles.quietHours })
      .from(routines)
      .innerJoin(familyMembers, memberOf(routines))
      .leftJoin(userProfiles, eq(userProfiles.userId, familyMembers.userId))
      .where(and(reminds(routines), eq(routines.isActive, true))),
  ]);
  const completions = routineRows.length
    ? await db
        .select()
        .from(routineCompletions)
        .where(
          and(
            inArray(routineCompletions.routineId, routineRows.map(({ work }) => work.id)),
            inArray(routineCompletions.date, dates),
          ),
        )
    : [];
  const completed = new Set(completions.map((row) => `${row.routineId} ${row.date}`));

  type Row = (typeof taskRows)[number] | (typeof routineRows)[number];
  const wanted = (row: Row, date: string, done: boolean, doneAt: number): Wanted => {
    const ringAt = instantOf(date, row.work.timeOfDay!);
    const { alwaysRings, userId: person } = row.member;
    const kind = alarmKind({
      reminder: row.work.reminder as Reminder,
      at: ringAt,
      own: row.work.reminderBy === person,
      alwaysRings,
      quietHours: row.quietHours,
    });
    return {
      familyId: row.work.familyId,
      userId: person,
      taskId: null,
      routineId: null,
      date,
      title: visibleText(row.work.title),
      kind,
      ringAt,
      again: alwaysRings && kind === 'alarm',
      setBy: row.work.reminderBy,
      state: done ? 'done' : 'on',
      doneAt: done ? doneAt : null,
    };
  };

  return [
    ...taskRows.map((row) => ({
      ...wanted(row, row.work.dueDate!, row.work.status === 'done', row.work.completedAt ?? now),
      taskId: row.work.id,
    })),
    ...routineRows.flatMap((row) =>
      dates
        .filter((date) => isDueOn(scheduleOf(row.work), date))
        .map((date) => ({
          ...wanted(row, date, completed.has(`${row.work.id} ${date}`), now),
          routineId: row.work.id,
        })),
    ),
  ];
}

type Change = Partial<typeof alarms.$inferInsert>;

/** What to change on a planned alarm, or null when it is right as it is. */
function changeTo(row: AlarmRow, wanted: Wanted | undefined, now: number): Change | null {
  if (!wanted) return row.state === 'off' ? null : { state: 'off' };

  const moved = wanted.ringAt !== row.ringAt;
  if (wanted.ringAt <= now) {
    // Moved to a time that is already over: nothing to ring for.
    if (moved) return row.state === 'off' ? null : { state: 'off' };
    // Once it has rung, only being done still matters.
    return row.state === 'on' && wanted.state === 'done'
      ? { state: 'done', doneAt: wanted.doneAt }
      : null;
  }

  const { title, kind, ringAt, again, setBy, state } = wanted;
  const same =
    !moved &&
    title === row.title &&
    kind === row.kind &&
    again === row.again &&
    setBy === row.setBy &&
    state === row.state;
  if (same) return null;
  return {
    title,
    kind,
    ringAt,
    again,
    setBy,
    state,
    doneAt: state === 'done' ? wanted.doneAt : null,
    notifiedAt: null,
    toldMissedAt: null,
    toldDoneAt: null,
  };
}

/**
 * Makes the alarms match the family's work. Nothing else in the app has to
 * know about alarms: a task that is moved, done, deleted or handed to someone
 * else shows up here as a difference.
 */
export async function planAlarms(db: Database, now: number, userId?: string): Promise<void> {
  const [wanted, planned] = await Promise.all([
    wantedAlarms(db, now, userId),
    db
      .select()
      .from(alarms)
      .where(
        and(
          gt(alarms.ringAt, now - AGAIN_FOR_MS),
          userId ? eq(alarms.userId, userId) : undefined,
        ),
      ),
  ]);
  const wantedByKey = new Map(wanted.map((row) => [keyOf(row), row]));

  for (const row of planned) {
    const change = changeTo(row, wantedByKey.get(keyOf(row)), now);
    if (!change) continue;
    await db
      .update(alarms)
      .set({ ...change, revision: sql`${alarms.revision} + 1` })
      .where(and(eq(alarms.id, row.id), eq(alarms.revision, row.revision)));
  }

  const known = new Set(planned.map(keyOf));
  const added = wanted.filter(
    (row) =>
      row.state === 'on' &&
      row.ringAt > now &&
      row.ringAt <= now + PLAN_AHEAD_MS &&
      !known.has(keyOf(row)),
  );
  if (added.length === 0) return;
  await db
    .insert(alarms)
    .values(
      added.map((row) => ({
        ...row,
        // Swift prints UUIDs in capitals, and phones send the ID back.
        id: randomUUID().toUpperCase(),
        createdAt: now,
      })),
    )
    // Planned by another request at the same moment.
    .onConflictDoNothing();
}

/** The alarms a phone should hold: those to come, and any that may still be ringing again. */
export const heldAlarms = (now: number) =>
  and(
    eq(alarms.state, 'on'),
    eq(alarms.kind, 'alarm'),
    or(gt(alarms.ringAt, now), and(eq(alarms.again, true), gt(alarms.ringAt, now - AGAIN_FOR_MS))),
  );

export const forgetOldAlarms = (db: Database, before: number, orphansBefore: number) =>
  db
    .delete(alarms)
    .where(
      or(
        lte(alarms.ringAt, before),
        // Their family is gone, and the phones have had time to hear of it.
        and(sql`${alarms.familyId} is null`, lte(alarms.ringAt, orphansBefore)),
      ),
    );
