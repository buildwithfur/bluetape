import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { Alarm, AlarmQuery, PhoneState } from '@bluetape/core/contracts/alarms';
import type { Database } from '../db/client.js';
import { alarmDeliveries, alarmEvents, alarms, phones } from '../db/schema.js';
import { AppError } from '../lib/errors.js';
import { whoIsTold } from './alarmDelivery.js';
import type { AlarmRow } from './alarmPlan.js';
import { whoCanRing } from './phones.js';
import { requireActiveFamily } from './today.js';

async function phoneState(db: Database, alarm: AlarmRow): Promise<PhoneState> {
  const [held] = await db
    .select({ phoneId: phones.id })
    .from(alarmDeliveries)
    .innerJoin(phones, eq(phones.id, alarmDeliveries.phoneId))
    .where(
      and(
        eq(alarmDeliveries.alarmId, alarm.id),
        eq(phones.rings, true),
        sql`${alarmDeliveries.heldRevision} = ${alarm.revision}`,
      ),
    )
    .limit(1);
  if (held) return 'set';
  return (await whoCanRing(db, [alarm.userId])).size > 0 ? 'waiting' : 'none';
}

async function toAlarm(db: Database, row: AlarmRow): Promise<Alarm> {
  const [phone, events, [tells]] = await Promise.all([
    phoneState(db, row),
    db
      .select({ event: alarmEvents.event, at: alarmEvents.at })
      .from(alarmEvents)
      .where(eq(alarmEvents.alarmId, row.id))
      .orderBy(asc(alarmEvents.at)),
    whoIsTold(db, [row]),
  ]);
  return {
    id: row.id,
    kind: row.kind as Alarm['kind'],
    title: row.title,
    date: row.date,
    ringAt: row.ringAt,
    state: row.state as Alarm['state'],
    again: row.again,
    userId: row.userId,
    setBy: row.setBy,
    createdAt: row.createdAt,
    doneAt: row.doneAt,
    phone,
    events: events as Alarm['events'],
    tells: tells!,
  };
}

/** How one alarm went. Anyone in the family may see it. */
export async function getAlarm(db: Database, userId: string, id: string): Promise<Alarm> {
  const { familyId } = await requireActiveFamily(db, userId);
  const [row] = await db
    .select()
    .from(alarms)
    .where(and(eq(alarms.id, id), eq(alarms.familyId, familyId)))
    .limit(1);
  if (!row) throw new AppError(404, 'not_found', 'Alarm not found');
  return toAlarm(db, row);
}

/** The alarm of a task or routine on one day, or null when none is planned yet. */
export async function findAlarm(
  db: Database,
  userId: string,
  { kind, id, date }: AlarmQuery,
): Promise<Alarm | null> {
  const { familyId } = await requireActiveFamily(db, userId);
  const [row] = await db
    .select()
    .from(alarms)
    .where(
      and(
        eq(kind === 'task' ? alarms.taskId : alarms.routineId, id),
        eq(alarms.date, date),
        eq(alarms.familyId, familyId),
        sql`${alarms.state} <> 'off'`,
      ),
    )
    .orderBy(desc(alarms.createdAt))
    .limit(1);
  return row ? toAlarm(db, row) : null;
}
