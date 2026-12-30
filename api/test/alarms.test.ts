import { randomUUID } from 'node:crypto';
import type { Alarm, PhoneAlarm, PhoneAlarms } from '@bluetape/core/contracts/alarms';
import type { FamilyMember, Profile } from '@bluetape/core/contracts';
import type { Task } from '@bluetape/core/contracts/tasks';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { alarms, familyMembers, phones, tasks, userProfiles } from '../src/db/schema.js';
import { AGAIN_FOR_MS, instantOf } from '../src/lib/alarmRules.js';
import type { PushMessage, PushResult, SendPush } from '../src/push/index.js';
import {
  createAlarmRoutes,
  createPhoneReportRoutes,
  createPhoneRoutes,
} from '../src/routes/alarms.js';
import { createFamilyRoutes } from '../src/routes/families.js';
import { createMemberRoutes } from '../src/routes/members.js';
import { createProfileRoutes } from '../src/routes/profile.js';
import { createRoutineRoutes } from '../src/routes/routines.js';
import { createTaskRoutes } from '../src/routes/tasks.js';
import { runAlarms } from '../src/services/alarmDelivery.js';
import { recordEvents, registerPhone, requirePhone } from '../src/services/phones.js';
import { createTestDatabase, type TestDatabase } from './helpers/db.js';
import { bodyOf, createTestApp, request, seedFamily, type FamilySetup } from './helpers/domain.js';

// A Friday.
const DAY = '2026-11-06';
const MINUTE = 60_000;
const at = (time: string, date = DAY) => instantOf(date, time);

let testDb: TestDatabase;
let family: FamilySetup;
let app: ReturnType<typeof createTestApp>;
let sent: Array<{ token: string; message: PushMessage }>;
let answer: PushResult;
const send: SendPush = async ({ token }, message) => {
  sent.push({ token, message });
  return answer;
};

beforeAll(async () => {
  testDb = await createTestDatabase();
});
afterAll(() => testDb.close());
beforeEach(async () => {
  await testDb.reset();
  family = await seedFamily(testDb.db);
  sent = [];
  answer = 'sent';
  const { db } = testDb;
  app = createTestApp((routes) => {
    routes.route('/tasks', createTaskRoutes(db));
    routes.route('/routines', createRoutineRoutes(db));
    routes.route('/profile', createProfileRoutes(db));
    routes.route('/families', createFamilyRoutes(db, undefined));
    routes.route('/families', createMemberRoutes(db));
    routes.route('/alarms', createAlarmRoutes(db));
    routes.route('/phones', createPhoneRoutes(db));
    routes.route('/phone', createPhoneReportRoutes(db));
  });
});

// ─── Helpers ────────────────────────────────────────────────────────

const keyOf = (userId: string) => `${userId}-key`.padEnd(40, 'x');
/** A phone for each person, with a token that is their ID. */
const addPhone = (userId: string, now: number, rings = true) =>
  registerPhone(
    testDb.db,
    userId,
    { key: keyOf(userId), platform: 'android', pushToken: userId, rings },
    now,
  );

async function addTask(input: object = {}, by = family.ownerId): Promise<Task> {
  const response = await request(app, 'POST', '/tasks', by, {
    title: 'Tidy your room',
    dueDate: DAY,
    timeOfDay: '17:30',
    assigneeId: family.memberId,
    reminder: 'alarm',
    ...input,
  });
  expect(response.status).toBe(201);
  return bodyOf<Task>(response);
}

/** Runs the clock and gives what was pushed: `token: what`. */
async function tick(now: number): Promise<string[]> {
  sent = [];
  await runAlarms(testDb.db, send, now);
  return sent
    .map(({ token, message }) =>
      message.kind === 'alarm'
        ? `${token}: ${message.alarm.action}`
        : `${token}: ${message.text.title} / ${message.text.body}`,
    )
    .sort();
}

const lastAlarm = (): PhoneAlarm => {
  const { message } = sent.find(({ message }) => message.kind === 'alarm')!;
  if (message.kind !== 'alarm') throw new Error('not an alarm');
  return message.alarm;
};

let eventCount = 0;
async function report(userId: string, alarm: PhoneAlarm, event: 'set' | 'rang' | 'stopped' | 'done', now: number) {
  const phone = await requirePhone(testDb.db, keyOf(userId));
  const events = [
    { id: `e${(eventCount += 1)}`, alarmId: alarm.id, revision: alarm.revision, event, at: now },
  ];
  await recordEvents(testDb.db, phone, { events }, now);
}

const alwaysRings = (userId: string) =>
  testDb.db.update(familyMembers).set({ alwaysRings: true }).where(eq(familyMembers.userId, userId));

// ─── Setting ────────────────────────────────────────────────────────

it('sends an alarm once, and again only to a phone that does not answer', async () => {
  await addPhone(family.memberId, at('09:00'));
  await addTask();
  expect(await tick(at('10:00'))).toEqual([`${family.memberId}: set`]);
  const alarm = lastAlarm();
  expect(alarm).toMatchObject({
    title: 'Tidy your room',
    from: `From ${family.ownerId}`,
    ringAt: at('17:30'),
    again: null,
  });
  expect(await tick(at('10:01'))).toEqual([]);
  expect(await tick(at('10:31'))).toEqual([`${family.memberId}: set`]);
  await report(family.memberId, alarm, 'set', at('10:32'));
  expect(await tick(at('12:00'))).toEqual([]);
  // It rings by itself, so nothing is sent at the time.
  expect(await tick(at('17:30'))).toEqual([]);
});

it('gives the app its alarms when it opens, so that nothing is pushed', async () => {
  await addTask({ title: 'Buy [[page:p1|milk]]' });
  const { alarms: held } = await addPhone(family.memberId, at('10:00'));
  expect(held).toMatchObject([{ action: 'set', title: 'Buy milk' }]);
  await report(family.memberId, held[0]!, 'set', at('10:00'));
  expect(await tick(at('10:01'))).toEqual([]);
});

it('moves, renames, hands over and takes back', async () => {
  const { ownerId, adminId, memberId } = family;
  await addPhone(memberId, at('09:00'));
  await addPhone(adminId, at('09:00'));
  const task = await addTask();
  await tick(at('10:00'));
  const first = lastAlarm();
  await report(memberId, first, 'set', at('10:00'));

  await request(app, 'PATCH', `/tasks/${task.id}`, ownerId, { timeOfDay: '18:00' });
  expect(await tick(at('10:10'))).toEqual([`${memberId}: set`]);
  expect(lastAlarm()).toMatchObject({ id: first.id, revision: 2, ringAt: at('18:00') });

  await request(app, 'PATCH', `/tasks/${task.id}`, ownerId, { assigneeId: adminId });
  expect(await tick(at('10:20'))).toEqual([`${adminId}: set`, `${memberId}: clear`]);

  await request(app, 'DELETE', `/tasks/${task.id}`, ownerId);
  expect(await tick(at('10:30'))).toEqual([`${adminId}: clear`]);
});

it('takes the alarm back when the work is ticked early, and sets it again when unticked', async () => {
  await addPhone(family.memberId, at('09:00'));
  const task = await addTask();
  await tick(at('10:00'));
  await request(app, 'POST', `/tasks/${task.id}/toggle`, family.memberId);
  expect(await tick(at('10:10'))).toEqual([`${family.memberId}: clear`]);
  await request(app, 'POST', `/tasks/${task.id}/toggle`, family.memberId);
  expect(await tick(at('10:20'))).toEqual([`${family.memberId}: set`]);
});

it('takes alarms back from someone who leaves, and when the family is deleted', async () => {
  const { familyId, ownerId, memberId, adminId } = family;
  await addPhone(memberId, at('09:00'));
  await addPhone(adminId, at('09:00'));
  await addTask();
  await addTask({ assigneeId: adminId });
  await tick(at('10:00'));
  await request(app, 'DELETE', `/families/${familyId}/members/${memberId}`, ownerId);
  expect(await tick(at('10:10'))).toEqual([`${memberId}: clear`]);
  await request(app, 'DELETE', `/families/${familyId}`, ownerId);
  expect(await tick(at('10:20'))).toEqual([`${adminId}: clear`]);
  await tick(at('20:00'));
  expect(await testDb.db.select().from(alarms)).toEqual([]);
});

it('sets nothing without a time or a person, or for a time that is over', async () => {
  await addPhone(family.memberId, at('09:00'));
  expect((await addTask({ timeOfDay: null })).reminder).toBeNull();
  expect((await addTask({ assigneeId: null })).reminder).toBeNull();
  await addTask({ timeOfDay: '09:30' });
  expect(await tick(at('10:00'))).toEqual([]);
});

it('keeps an alarm from an app that does not know of reminders', async () => {
  const task = await addTask();
  const response = await request(app, 'PATCH', `/tasks/${task.id}`, family.adminId, {
    title: 'Tidy up',
    timeOfDay: '17:30',
    assigneeId: family.memberId,
  });
  expect((await bodyOf<Task>(response)).reminder).toBe('alarm');
  const [row] = await testDb.db.select().from(tasks).where(eq(tasks.id, task.id));
  // A new title does not make it the admin's alarm.
  expect(row!.reminderBy).toBe(family.ownerId);
});

it('repeats on each day, pushed at most 12 hours before', async () => {
  const { ownerId, memberId } = family;
  await addPhone(memberId, at('06:00'));
  const response = await request(app, 'POST', '/routines', ownerId, {
    title: 'Thaw the chicken',
    frequency: 'daily',
    timeOfDay: '16:30',
    assigneeId: memberId,
    reminder: 'alarm',
  });
  const { id } = await bodyOf<{ id: string }>(response);
  expect(await tick(at('07:00'))).toEqual([`${memberId}: set`]);
  const today = lastAlarm();
  await report(memberId, today, 'set', at('07:00'));
  await report(memberId, today, 'done', at('16:31'));
  expect(await tick(at('20:00'))).toEqual([]);
  expect(await tick(at('07:00', '2026-11-07'))).toEqual([`${memberId}: set`]);
  expect(lastAlarm().ringAt).toBe(at('16:30', '2026-11-07'));

  await request(app, 'PATCH', `/routines/${id}`, ownerId, { isActive: false });
  expect(await tick(at('07:10', '2026-11-07'))).toEqual([`${memberId}: clear`]);
});

// ─── Quiet hours ────────────────────────────────────────────────────

it('notifies instead of ringing in quiet hours, unless it is urgent', async () => {
  const { ownerId, adminId } = family;
  await addPhone(adminId, at('09:00'));
  const quietHours = { start: '09:00', end: '18:00', days: [1, 2, 3, 4, 5] };
  const saved = await request(app, 'PATCH', '/profile', adminId, { quietHours });
  expect((await bodyOf<Profile>(saved)).quietHours).toEqual(quietHours);

  await addTask({ title: 'Call the plumber', assigneeId: adminId });
  await addTask({ title: 'Mine', assigneeId: adminId }, adminId);
  await addTask({ title: 'Fetch Adam', assigneeId: adminId, reminder: 'urgent' });
  await tick(at('10:00'));
  const rings = sent.flatMap(({ message }) => (message.kind === 'alarm' ? [message.alarm] : []));
  expect(rings.map(({ title }) => title).sort()).toEqual(['Fetch Adam', 'Mine']);
  for (const alarm of rings) await report(adminId, alarm, 'set', at('10:00'));

  expect(await tick(at('17:30'))).toEqual([`${adminId}: Call the plumber / From ${ownerId}`]);
  expect(await tick(at('17:31'))).toEqual([]);
});

it('goes quiet on the phone when quiet hours are set later', async () => {
  const { adminId } = family;
  await addPhone(adminId, at('09:00'));
  await addTask({ assigneeId: adminId });
  await tick(at('10:00'));
  await request(app, 'PATCH', '/profile', adminId, {
    quietHours: { start: '09:00', end: '18:00', days: [5] },
  });
  expect(await tick(at('10:10'))).toEqual([`${adminId}: clear`]);
});

it('lets only admins ring in the quiet hours of others', async () => {
  const urgent = { title: 'Now', dueDate: DAY, timeOfDay: '17:30', reminder: 'urgent' };
  const { memberId, ownerId } = family;
  const forOwner = await request(app, 'POST', '/tasks', memberId, { ...urgent, assigneeId: ownerId });
  expect(forOwner.status).toBe(403);
  const own = await request(app, 'POST', '/tasks', memberId, { ...urgent, assigneeId: memberId });
  expect(own.status).toBe(201);
});

// ─── Alarms that always ring ────────────────────────────────────────

it('rings again until done, and tells the family both ways', async () => {
  const { ownerId, adminId, memberId } = family;
  for (const person of [ownerId, adminId, memberId]) await addPhone(person, at('09:00'));
  await alwaysRings(memberId);
  await testDb.db
    .update(userProfiles)
    .set({ quietHours: { start: '09:00', end: '18:00', days: [5] } })
    .where(eq(userProfiles.userId, memberId));
  const task = await addTask();
  expect(await tick(at('10:00'))).toEqual([`${memberId}: set`]);
  const alarm = lastAlarm();
  expect(alarm).toMatchObject({
    again: { seconds: 120, times: 5 },
    labels: { stop: 'Snooze 2 min' },
  });
  await report(memberId, alarm, 'set', at('10:00'));
  await report(memberId, alarm, 'rang', at('17:30'));
  await report(memberId, alarm, 'stopped', at('17:31'));
  expect(await tick(at('17:39'))).toEqual([]);
  expect(await tick(at('17:40'))).toEqual([
    `${adminId}: Tidy your room / ${memberId}: not done yet`,
    `${ownerId}: Tidy your room / ${memberId}: not done yet`,
  ]);
  expect(await tick(at('17:41'))).toEqual([]);

  await report(memberId, alarm, 'done', at('17:45'));
  expect(await tick(at('17:46'))).toEqual([
    `${adminId}: Tidy your room / ${memberId}: done`,
    `${ownerId}: Tidy your room / ${memberId}: done`,
  ]);
  const [row] = await testDb.db.select().from(tasks).where(eq(tasks.id, task.id));
  expect(row).toMatchObject({ status: 'done', completedAt: at('17:45') });

  const response = await request(
    app,
    'GET',
    `/alarms?kind=task&id=${task.id}&date=${DAY}`,
    adminId,
  );
  const story = await bodyOf<Alarm>(response);
  expect(story.events.map(({ event }) => event)).toEqual(['set', 'rang', 'stopped', 'done']);
  expect(story).toMatchObject({ state: 'done', userId: memberId, tells: [ownerId, adminId] });
  const outside = await request(app, 'GET', `/alarms/${story.id}`, family.outsiderId);
  expect(outside.status).toBe(404);
});

it('stops the ringing when the work is ticked in the app instead', async () => {
  const { memberId } = family;
  await addPhone(memberId, at('09:00'));
  await alwaysRings(memberId);
  const task = await addTask();
  await tick(at('10:00'));
  await report(memberId, lastAlarm(), 'set', at('10:00'));
  await testDb.db
    .update(tasks)
    .set({ status: 'done', completedAt: at('17:32') })
    .where(eq(tasks.id, task.id));
  expect(await tick(at('17:33'))).toEqual([`${memberId}: clear`]);
});

it('gives up on an alarm that is long over', async () => {
  const { memberId } = family;
  await addPhone(memberId, at('09:00'));
  await alwaysRings(memberId);
  await addTask();
  await tick(at('10:00'));
  expect((await addPhone(memberId, at('17:32'))).alarms).toHaveLength(1);
  expect((await addPhone(memberId, at('17:30') + AGAIN_FOR_MS + MINUTE)).alarms).toEqual([]);
});

it('lets those who look after someone decide that their alarms always ring', async () => {
  const { familyId, ownerId, adminId, memberId } = family;
  const change = (by: string, who: string, body: object) =>
    request(app, 'PATCH', `/families/${familyId}/members/${who}`, by, body);
  const changed = await change(adminId, memberId, { alwaysRings: true });
  expect(await bodyOf<FamilyMember>(changed)).toMatchObject({ alwaysRings: true, role: 'user' });
  expect((await change(memberId, memberId, { alwaysRings: false })).status).toBe(403);
  expect((await change(adminId, ownerId, { alwaysRings: true })).status).toBe(403);
  expect((await change(adminId, memberId, { role: 'admin' })).status).toBe(403);
  expect((await change(ownerId, adminId, { alwaysRings: true })).status).toBe(200);
  expect((await change(ownerId, memberId, { role: 'admin' })).status).toBe(200);
});

// ─── Phones ─────────────────────────────────────────────────────────

it('notifies a phone that may not ring, or never got the alarm', async () => {
  const { memberId, ownerId } = family;
  await addPhone(memberId, at('09:00'), false);
  await addTask();
  expect(await tick(at('10:00'))).toEqual([]);
  expect(await tick(at('17:30'))).toEqual([`${memberId}: Tidy your room / From ${ownerId}`]);

  await addPhone(memberId, at('18:00'));
  await addTask({ timeOfDay: '19:00' });
  expect(await tick(at('18:01'))).toEqual([`${memberId}: set`]);
  expect(await tick(at('19:00'))).toContain(`${memberId}: Tidy your room / From ${ownerId}`);
});

it('forgets a phone whose app was deleted, and says who can ring', async () => {
  const { familyId, ownerId, memberId } = family;
  const canRing = async () => {
    const members = await request(app, 'GET', `/families/${familyId}/members`, ownerId);
    return (await bodyOf<FamilyMember[]>(members)).find((row) => row.userId === memberId)!.canRing;
  };
  expect(await canRing()).toBe(false);
  await addPhone(memberId, at('09:00'));
  expect(await canRing()).toBe(true);
  await addTask();
  answer = 'gone';
  await tick(at('10:00'));
  expect(await canRing()).toBe(false);
});

it('moves a phone to whoever signs in on it, and off it when they sign out', async () => {
  const { memberId, adminId } = family;
  const phone = { key: keyOf('shared'), platform: 'ios', pushToken: 'token', rings: true };
  const register = (userId: string, body: object = phone) =>
    app.request('/phones', {
      method: 'PUT',
      headers: { 'x-test-user-id': userId, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  expect(await bodyOf<PhoneAlarms>(await register(memberId))).toEqual({ alarms: [] });
  await register(adminId);
  // The app was deleted and installed again.
  await register(adminId, { ...phone, key: keyOf('new') });
  const rows = await testDb.db.select().from(phones);
  expect(rows.map(({ userId }) => userId)).toEqual([adminId]);

  const signOut = (key: string) =>
    app.request('/phone', { method: 'DELETE', headers: { authorization: `Phone ${key}` } });
  expect((await signOut(keyOf('shared'))).status).toBe(401);
  expect((await signOut(keyOf('new'))).status).toBe(204);
  expect(await testDb.db.select().from(phones)).toEqual([]);
});

it('takes reports only about the alarms of the person whose phone it is', async () => {
  const { memberId, adminId } = family;
  await addPhone(memberId, at('09:00'));
  await addPhone(adminId, at('09:00'));
  const task = await addTask();
  await tick(at('10:00'));
  const alarm = lastAlarm();
  await report(adminId, alarm, 'done', at('17:31'));
  // From before it was moved to 17:30.
  await report(memberId, alarm, 'done', at('12:00'));
  const pending = and(eq(tasks.id, task.id), eq(tasks.status, 'pending'));
  expect(await testDb.db.select().from(tasks).where(pending)).toHaveLength(1);
});

it('rings for someone who takes the place of a person the family was waiting for', async () => {
  const { memberId, adminId, familyId } = family;
  await addPhone(memberId, at('09:00'));
  const members = `/families/${familyId}`;
  const lina = await bodyOf<FamilyMember>(
    await request(app, 'POST', `${members}/people`, adminId, {
      requestId: randomUUID(),
      displayName: 'Lina',
    }),
  );
  expect(lina.canRing).toBe(false);
  await addTask({ assigneeId: lina.userId });
  expect(await tick(at('10:00'))).toEqual([]);

  const joined = await request(app, 'POST', `${members}/members/${memberId}/merge`, adminId, {
    waitingUserId: lina.userId,
  });
  expect(await bodyOf<FamilyMember>(joined)).toMatchObject({ waiting: false, canRing: true });
  expect(await tick(at('10:01'))).toEqual([`${memberId}: set`]);
  expect(lastAlarm()).toMatchObject({ title: 'Tidy your room' });
});
