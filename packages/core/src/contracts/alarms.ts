import { z } from 'zod';
import { idSchema, sgDateSchema, unixMsSchema } from './common.js';
import { calendarDateSchema } from './today.js';

/**
 * Family alarms. A task or routine holds the reminder; an alarm is one time it
 * goes off on one person's phones. The server plans alarms and the phones keep
 * them, so an alarm that has arrived rings without a connection.
 */

/** Where a phone's alarms stand. */
export const phoneStateSchema = z.enum([
  /** No phone of theirs may ring. */
  'none',
  /** Not on a phone yet. */
  'waiting',
  'set',
]);
export type PhoneState = z.infer<typeof phoneStateSchema>;

// ─── What a phone keeps ─────────────────────────────────────────────

/** The Kotlin and Swift code read this shape. All words are in the person's language. */
export const phoneAlarmSchema = z.object({
  /** An upper-case UUID: Swift prints them that way. */
  id: z.string(),
  /** Goes up with every change, so the server knows which one a phone holds. */
  revision: z.number().int(),
  /** `clear` takes the alarm off the phone. */
  action: z.enum(['set', 'clear']),
  title: z.string(),
  /** Who set it, such as "From Dad". */
  from: z.string().nullable(),
  ringAt: unixMsSchema,
  /** Rings again after a stop that was not "done". Null rings once. */
  again: z.object({ seconds: z.number().int(), times: z.number().int() }).nullable(),
  labels: z.object({ done: z.string(), stop: z.string() }),
});
export type PhoneAlarm = z.infer<typeof phoneAlarmSchema>;

// ─── Phones ─────────────────────────────────────────────────────────

/** Made on the phone. It can report on that phone's alarms, and nothing else. */
const phoneKeySchema = z.string().min(32).max(200);

/** `PUT /phones`: this phone now belongs to the caller. Answers with its alarms. */
export const registerPhoneSchema = z.object({
  key: phoneKeySchema,
  platform: z.enum(['ios', 'android']),
  /** Null until the person allows notifications. */
  pushToken: z.string().min(1).max(4096).nullable(),
  /** Whether the person has allowed alarms on it. */
  rings: z.boolean(),
});
export type RegisterPhoneInput = z.infer<typeof registerPhoneSchema>;

export const phoneAlarmsSchema = z.object({ alarms: z.array(phoneAlarmSchema) });
export type PhoneAlarms = z.infer<typeof phoneAlarmsSchema>;

export const phoneEventNameSchema = z.enum([
  'set',
  'cleared',
  'failed',
  'rang',
  'stopped',
  'unanswered',
  'done',
]);
export type PhoneEventName = z.infer<typeof phoneEventNameSchema>;

/** `POST /phone/events`, signed with the phone's key. Safe to send twice. */
export const phoneEventsSchema = z.object({
  events: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        alarmId: z.string().min(1).max(64),
        revision: z.number().int(),
        event: phoneEventNameSchema,
        at: unixMsSchema,
      }),
    )
    .min(1)
    .max(100),
});
export type PhoneEvents = z.infer<typeof phoneEventsSchema>;

// ─── How an alarm went ──────────────────────────────────────────────

export const alarmSchema = z.object({
  id: idSchema,
  kind: z.enum(['notification', 'alarm']),
  title: z.string(),
  date: sgDateSchema,
  ringAt: unixMsSchema,
  state: z.enum(['on', 'done', 'off']),
  /** Rings again until it is done, and the family hears how it went. */
  again: z.boolean(),
  /** Whose phone it is on. */
  userId: idSchema,
  setBy: idSchema.nullable(),
  createdAt: unixMsSchema,
  doneAt: unixMsSchema.nullable(),
  phone: phoneStateSchema,
  /** Oldest first. */
  events: z.array(z.object({ event: phoneEventNameSchema, at: unixMsSchema })),
  /** Who hears that it was done, or was not. */
  tells: z.array(idSchema),
});
export type Alarm = z.infer<typeof alarmSchema>;

/** `GET /alarms?kind=&id=&date=`: the alarm of one piece of work, or null. */
export const alarmQuerySchema = z.object({
  kind: z.enum(['task', 'routine']),
  id: idSchema,
  date: calendarDateSchema,
});
export type AlarmQuery = z.infer<typeof alarmQuerySchema>;
