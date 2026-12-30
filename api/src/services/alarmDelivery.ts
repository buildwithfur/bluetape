import { and, eq, gt, inArray, isNotNull, isNull, lte, or, sql } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { alarmDeliveries, alarms, families, familyMembers, phones } from '../db/schema.js';
import {
  AGAIN_FOR_MS,
  KEEP_MS,
  LATE_MS,
  PUSH_ROUTINES_AHEAD_MS,
  RESEND_MS,
  TELL_MISSED_MS,
  TELL_WITHIN_MS,
} from '../lib/alarmRules.js';
import { alarmTime, alarmWords } from '../lib/alarmText.js';
import type { PushMessage, SendPush } from '../push/index.js';
import { forgetOldAlarms, planAlarms, type AlarmRow } from './alarmPlan.js';
import { localesOf, namesIn, toPhoneAlarm, type PhoneRow } from './phones.js';

type Phone = Pick<PhoneRow, 'id' | 'platform' | 'pushToken'>;

const workLink = (alarm: AlarmRow) =>
  alarm.taskId || alarm.routineId
    ? `/tasks/${alarm.taskId ?? alarm.routineId}?kind=${alarm.taskId ? 'task' : 'routine'}&day=${alarm.date}`
    : '/';

async function push(
  db: Database,
  send: SendPush,
  phone: Phone,
  message: PushMessage,
  expiresAt: number,
): Promise<void> {
  if (!phone.pushToken) return;
  const target = { platform: phone.platform as 'ios' | 'android', token: phone.pushToken };
  if ((await send(target, message, expiresAt)) !== 'gone') return;
  // Only this token: the app may have sent a new one in the meantime.
  await db
    .update(phones)
    .set({ pushToken: null })
    .where(and(eq(phones.id, phone.id), eq(phones.pushToken, phone.pushToken)));
}

/** Sends phones the alarms they do not hold yet, and takes back those they should not have. */
export async function deliverAlarms(db: Database, send: SendPush, now: number): Promise<void> {
  const isSet = and(eq(alarms.state, 'on'), eq(alarms.kind, 'alarm'));
  const rows = await db
    .select({ alarm: alarms, phone: phones, delivery: alarmDeliveries })
    .from(alarms)
    .innerJoin(phones, eq(phones.userId, alarms.userId))
    .leftJoin(
      alarmDeliveries,
      and(eq(alarmDeliveries.alarmId, alarms.id), eq(alarmDeliveries.phoneId, phones.id)),
    )
    .where(
      and(
        eq(phones.rings, true),
        isNotNull(phones.pushToken),
        sql`coalesce(${alarmDeliveries.heldRevision}, 0) < ${alarms.revision}`,
        or(
          sql`coalesce(${alarmDeliveries.sentRevision}, 0) < ${alarms.revision}`,
          lte(alarmDeliveries.sentAt, now - RESEND_MS),
        ),
        or(
          and(
            isSet,
            gt(alarms.ringAt, now - LATE_MS),
            or(isNull(alarms.routineId), lte(alarms.ringAt, now + PUSH_ROUTINES_AHEAD_MS)),
          ),
          // Only a phone that may hold it, and only while it could still ring there.
          and(
            sql`not (${isSet})`,
            isNotNull(alarmDeliveries.alarmId),
            or(
              gt(alarms.ringAt, now),
              and(eq(alarms.again, true), gt(alarms.ringAt, now - AGAIN_FOR_MS)),
            ),
          ),
        ),
      ),
    );
  if (rows.length === 0) return;

  const [nameOf, locales] = await Promise.all([
    namesIn(db, rows.map(({ alarm }) => alarm.familyId)),
    localesOf(db, rows.map(({ alarm }) => alarm.userId)),
  ]);
  await Promise.all(
    rows.map(async ({ alarm, phone }) => {
      const locale = locales.get(alarm.userId);
      const words = alarmWords(locale);
      const phoneAlarm = toPhoneAlarm(alarm, nameOf(alarm.familyId, alarm.setBy), locale);
      const sent = { sentRevision: alarm.revision, sentAt: now };
      await db
        .insert(alarmDeliveries)
        .values({ alarmId: alarm.id, phoneId: phone.id, ...sent })
        .onConflictDoUpdate({
          target: [alarmDeliveries.alarmId, alarmDeliveries.phoneId],
          set: sent,
        });
      const line =
        phoneAlarm.action === 'set'
          ? [words.alarmAt(alarmTime(alarm.ringAt, locale, now)), phoneAlarm.from]
          : [words.alarmOff];
      await push(
        db,
        send,
        phone,
        {
          kind: 'alarm',
          alarm: phoneAlarm,
          text: { title: alarm.title, body: line.filter(Boolean).join(' · ') },
        },
        alarm.ringAt + (alarm.again ? AGAIN_FOR_MS : LATE_MS),
      );
    }),
  );
}

/** Takes the alarms that `when` picks, each only once however many servers run. */
const claim = (
  db: Database,
  column: 'notifiedAt' | 'toldMissedAt' | 'toldDoneAt',
  now: number,
  when: ReturnType<typeof and>,
) =>
  db
    .update(alarms)
    .set({ [column]: now })
    .where(and(isNull(alarms[column]), gt(alarms.ringAt, now - TELL_WITHIN_MS), when))
    .returning();

/**
 * Reminders whose time has come: those that only notify, and on phones that do
 * not hold the alarm, in place of it.
 */
async function notifyDue(db: Database, send: SendPush, now: number): Promise<void> {
  const due = await claim(
    db,
    'notifiedAt',
    now,
    and(eq(alarms.state, 'on'), lte(alarms.ringAt, now)),
  );
  if (due.length === 0) return;

  const rows = await db
    .select({ alarm: alarms, phone: phones, held: alarmDeliveries.heldRevision })
    .from(alarms)
    .innerJoin(phones, eq(phones.userId, alarms.userId))
    .leftJoin(
      alarmDeliveries,
      and(eq(alarmDeliveries.alarmId, alarms.id), eq(alarmDeliveries.phoneId, phones.id)),
    )
    .where(inArray(alarms.id, due.map(({ id }) => id)));
  const [nameOf, locales] = await Promise.all([
    namesIn(db, due.map(({ familyId }) => familyId)),
    localesOf(db, due.map(({ userId }) => userId)),
  ]);
  await Promise.all(
    rows
      .filter(({ alarm, phone, held }) => {
        const rings = alarm.kind === 'alarm' && phone.rings && held === alarm.revision;
        return !rings;
      })
      .map(({ alarm, phone }) => {
        const words = alarmWords(locales.get(alarm.userId));
        const from = nameOf(alarm.familyId, alarm.setBy);
        const text = {
          title: alarm.title,
          body: from && alarm.setBy !== alarm.userId ? words.from(from) : '',
        };
        return push(
          db,
          send,
          phone,
          { kind: 'notice', id: `${alarm.id}-due`, text, link: workLink(alarm), loud: true },
          alarm.ringAt + TELL_WITHIN_MS,
        );
      }),
  );
}

/** Whoever set the alarm, and the family's admins. */
export async function whoIsTold(
  db: Database,
  told: Array<Pick<AlarmRow, 'familyId' | 'userId' | 'setBy' | 'again'>>,
): Promise<string[][]> {
  const ids = [...new Set(told.map(({ familyId }) => familyId).filter((id) => id !== null))];
  if (ids.length === 0) return told.map(() => []);
  const members = await db
    .select({ member: familyMembers, ownerId: families.ownerUserId })
    .from(familyMembers)
    .innerJoin(families, eq(families.id, familyMembers.familyId))
    .where(inArray(familyMembers.familyId, ids));
  return told.map((alarm) =>
    alarm.again
      ? members
          .filter(
            ({ member, ownerId }) =>
              member.familyId === alarm.familyId &&
              member.userId !== alarm.userId &&
              (member.role === 'admin' ||
                member.userId === ownerId ||
                member.userId === alarm.setBy),
          )
          .map(({ member }) => member.userId)
      : [],
  );
}

/** For people whose alarms always ring, the family hears that it was done, or was not. */
async function tellFamily(db: Database, send: SendPush, now: number): Promise<void> {
  const always = and(eq(alarms.again, true), eq(alarms.kind, 'alarm'));
  const missed = await claim(
    db,
    'toldMissedAt',
    now,
    and(always, eq(alarms.state, 'on'), lte(alarms.ringAt, now - TELL_MISSED_MS)),
  );
  const done = await claim(
    db,
    'toldDoneAt',
    now,
    // Done before it rang is an ordinary tick.
    and(always, eq(alarms.state, 'done'), lte(alarms.ringAt, alarms.doneAt)),
  );
  const news = [...missed, ...done];
  if (news.length === 0) return;

  const told = await whoIsTold(db, news);
  const everyone = [...new Set(told.flat())];
  if (everyone.length === 0) return;
  const [nameOf, locales, theirPhones] = await Promise.all([
    namesIn(db, news.map(({ familyId }) => familyId)),
    localesOf(db, everyone),
    db.select().from(phones).where(inArray(phones.userId, everyone)),
  ]);
  await Promise.all(
    news.flatMap((alarm, index) =>
      theirPhones
        .filter((phone) => told[index]!.includes(phone.userId))
        .map((phone) => {
          const words = alarmWords(locales.get(phone.userId));
          const name = nameOf(alarm.familyId, alarm.userId) ?? '';
          const isDone = alarm.state === 'done';
          const text = {
            title: alarm.title,
            body: isDone ? words.isDone(name) : words.notDone(name),
          };
          return push(
            db,
            send,
            phone,
            {
              kind: 'notice',
              // The same for both, so that "done" takes the place of "not done yet".
              id: `${alarm.id}-told`,
              text,
              link: `/alarms/${alarm.id}`,
              loud: !isDone,
            },
            now + TELL_WITHIN_MS,
          );
        }),
    ),
  );
}

/** One turn of the alarm clock. */
export async function runAlarms(
  db: Database,
  send: SendPush,
  now = Date.now(),
): Promise<void> {
  await planAlarms(db, now);
  await deliverAlarms(db, send, now);
  await notifyDue(db, send, now);
  await tellFamily(db, send, now);
  await forgetOldAlarms(db, now - KEEP_MS, now - TELL_WITHIN_MS);
}
