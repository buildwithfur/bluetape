import { createHash, randomUUID } from 'node:crypto';
import { and, eq, inArray, isNotNull, ne, sql } from 'drizzle-orm';
import type {
  PhoneAlarm,
  PhoneAlarms,
  PhoneEvents,
  RegisterPhoneInput,
} from '@bluetape/core/contracts/alarms';
import type { Database } from '../db/client.js';
import {
  alarmDeliveries,
  alarmEvents,
  alarms,
  familyMembers,
  phones,
  routineCompletions,
  tasks,
  userProfiles,
} from '../db/schema.js';
import { AGAIN } from '../lib/alarmRules.js';
import { alarmWords } from '../lib/alarmText.js';
import { AppError } from '../lib/errors.js';
import { heldAlarms, planAlarms, type AlarmRow } from './alarmPlan.js';
import { requireProfile } from './permissions.js';

export type PhoneRow = typeof phones.$inferSelect;

const hashKey = (key: string) => createHash('sha256').update(key).digest('hex');

/** People with a phone that may ring. */
export async function whoCanRing(db: Database, userIds: string[]): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const rows = await db
    .selectDistinct({ userId: phones.userId })
    .from(phones)
    .where(
      and(inArray(phones.userId, userIds), eq(phones.rings, true), isNotNull(phones.pushToken)),
    );
  return new Set(rows.map(({ userId }) => userId));
}

/** The name each person goes by in the family that an alarm belongs to. */
export async function namesIn(
  db: Database,
  familyIds: Array<string | null>,
): Promise<(familyId: string | null, userId: string | null) => string | null> {
  const ids = [...new Set(familyIds.filter((id) => id !== null))];
  const rows = ids.length
    ? await db.select().from(familyMembers).where(inArray(familyMembers.familyId, ids))
    : [];
  const names = new Map(rows.map((row) => [`${row.familyId} ${row.userId}`, row.displayName]));
  return (familyId, userId) => names.get(`${familyId} ${userId}`) ?? null;
}

/** An alarm the way the phone keeps it. */
export function toPhoneAlarm(
  row: AlarmRow,
  from: string | null,
  locale: string | null | undefined,
): PhoneAlarm {
  const words = alarmWords(locale);
  return {
    id: row.id,
    revision: row.revision,
    action: row.state === 'on' && row.kind === 'alarm' ? 'set' : 'clear',
    title: row.title,
    from: from && row.setBy !== row.userId ? words.from(from) : null,
    ringAt: row.ringAt,
    again: row.again ? AGAIN : null,
    labels: { done: words.done, stop: row.again ? words.snooze : words.stop },
  };
}

/**
 * Makes a phone the caller's and gives back every alarm it should hold. Called
 * whenever the app opens, so a phone that missed a push catches up here.
 */
export async function registerPhone(
  db: Database,
  userId: string,
  input: RegisterPhoneInput,
  now = Date.now(),
): Promise<PhoneAlarms> {
  const { locale } = await requireProfile(db, userId);
  const keyHash = hashKey(input.key);
  const phone = {
    userId,
    platform: input.platform,
    pushToken: input.pushToken,
    rings: input.rings,
    updatedAt: now,
  };

  await db.transaction(async (tx) => {
    // The app was installed again, and made a new key.
    if (input.pushToken) {
      await tx
        .delete(phones)
        .where(and(eq(phones.pushToken, input.pushToken), ne(phones.keyHash, keyHash)));
    }
    const [before] = await tx.select().from(phones).where(eq(phones.keyHash, keyHash)).limit(1);
    // Someone else signed in on it. What it held was theirs.
    if (before && before.userId !== userId) {
      await tx.delete(phones).where(eq(phones.id, before.id));
    }
    await tx
      .insert(phones)
      .values({ id: randomUUID(), keyHash, ...phone })
      .onConflictDoUpdate({ target: phones.keyHash, set: phone });
  });
  if (!input.rings) return { alarms: [] };

  await planAlarms(db, now, userId);
  const rows = await db
    .select()
    .from(alarms)
    .where(and(eq(alarms.userId, userId), heldAlarms(now)));
  const nameOf = await namesIn(db, rows.map((row) => row.familyId));
  return { alarms: rows.map((row) => toPhoneAlarm(row, nameOf(row.familyId, row.setBy), locale)) };
}

/** The phone whose key this is, or 401. */
export async function requirePhone(db: Database, key: string | undefined): Promise<PhoneRow> {
  const [phone] = key
    ? await db.select().from(phones).where(eq(phones.keyHash, hashKey(key))).limit(1)
    : [];
  if (!phone) throw new AppError(401, 'unauthorized', 'Unknown phone');
  return phone;
}

export async function removePhone(db: Database, phone: PhoneRow): Promise<void> {
  await db.delete(phones).where(eq(phones.id, phone.id));
}

/** Ticks off the work an alarm was for. Already done stays done. */
async function finishWork(
  tx: Pick<Database, 'update' | 'insert'>,
  alarm: AlarmRow,
  at: number,
): Promise<void> {
  if (alarm.taskId) {
    await tx
      .update(tasks)
      .set({ status: 'done', completedAt: at })
      .where(and(eq(tasks.id, alarm.taskId), eq(tasks.status, 'pending')));
  }
  if (alarm.routineId && alarm.familyId) {
    await tx
      .insert(routineCompletions)
      .values({
        id: randomUUID(),
        familyId: alarm.familyId,
        routineId: alarm.routineId,
        date: alarm.date,
        completedBy: alarm.userId,
      })
      .onConflictDoNothing();
  }
}

/** Takes in what a phone says happened. It can only speak for its own person's alarms. */
export async function recordEvents(
  db: Database,
  phone: PhoneRow,
  { events }: PhoneEvents,
  now = Date.now(),
): Promise<void> {
  const own = await db
    .select()
    .from(alarms)
    .where(
      and(
        inArray(alarms.id, events.map(({ alarmId }) => alarmId)),
        eq(alarms.userId, phone.userId),
      ),
    );
  const byId = new Map(own.map((row) => [row.id, row]));

  for (const { id, alarmId, revision, event, at } of events) {
    const alarm = byId.get(alarmId);
    if (!alarm) continue;
    await db.transaction(async (tx) => {
      const [added] = await tx
        .insert(alarmEvents)
        // A phone's clock may be ahead.
        .values({ id, alarmId, event, at: Math.min(at, now) })
        .onConflictDoNothing()
        .returning();
      if (!added) return;

      let held = event === 'set' || event === 'cleared' ? revision : null;
      // A "done" from before it rings is about a time it has since been moved from.
      if (event === 'done' && at >= alarm.ringAt && alarm.state === 'on') {
        const doneAt = Math.max(alarm.ringAt, Math.min(at, now));
        await finishWork(tx, alarm, doneAt);
        const [done] = await tx
          .update(alarms)
          .set({
            state: 'done',
            doneAt,
            revision: sql`${alarms.revision} + 1`,
          })
          .where(and(eq(alarms.id, alarm.id), eq(alarms.state, 'on')))
          .returning();
        // This phone knows already; only the person's other phones need telling.
        held = done?.revision ?? null;
      }
      if (held === null) return;
      await tx
        .insert(alarmDeliveries)
        .values({ alarmId, phoneId: phone.id, heldRevision: held })
        .onConflictDoUpdate({
          target: [alarmDeliveries.alarmId, alarmDeliveries.phoneId],
          set: { heldRevision: sql`greatest(${alarmDeliveries.heldRevision}, ${held})` },
        });
    });
  }
}

/** The language each person reads. */
export async function localesOf(
  db: Database,
  userIds: string[],
): Promise<Map<string, string>> {
  if (userIds.length === 0) return new Map();
  const rows = await db
    .select({ userId: userProfiles.userId, locale: userProfiles.locale })
    .from(userProfiles)
    .where(inArray(userProfiles.userId, userIds));
  return new Map(rows.map(({ userId, locale }) => [userId, locale]));
}
