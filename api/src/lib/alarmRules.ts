import type { QuietHours } from '@bluetape/core/contracts/profile';
import type { Reminder } from '@bluetape/core/contracts/today';
import { addCalendarDays, singaporeDayBounds, singaporeToday } from './date.js';

/** The rules for family alarms, in one place so that they are easy to change. */

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

/** How far ahead alarms are planned. */
export const PLAN_AHEAD_MS = 36 * HOUR;
/** Repeating work is pushed only this long before, as most phones pick it up on their own by then. */
export const PUSH_ROUTINES_AHEAD_MS = 12 * HOUR;
/** A phone that has not said it holds an alarm is sent it again after this long. */
export const RESEND_MS = 30 * MINUTE;
/** A phone that was away still rings when it is back within this time. */
export const LATE_MS = 10 * MINUTE;

/** For people whose alarms always ring: after a stop that was not "done". */
export const AGAIN = { seconds: 120, times: 5 };
/** How long that can go on, with five minutes of ringing each time. */
export const AGAIN_FOR_MS = AGAIN.times * (AGAIN.seconds * 1000 + 5 * MINUTE);
/** Their family hears it is not done after this long. */
export const TELL_MISSED_MS = 10 * MINUTE;
/** Older news than this is not worth a notification. */
export const TELL_WITHIN_MS = 2 * HOUR;
/** Alarms are deleted after this long. */
export const KEEP_MS = 30 * 24 * HOUR;

const minutesOf = (time: string): number => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours! * 60 + minutes!;
};

/** The instant of a Singapore date and `HH:MM` time. */
export const instantOf = (date: string, time: string): number =>
  singaporeDayBounds(date).start + minutesOf(time) * MINUTE;

export function isQuiet(quiet: QuietHours | null, at: number): boolean {
  if (!quiet) return false;
  const today = singaporeToday(at);
  // Hours that run past midnight belong to the day they started on.
  return [today, addCalendarDays(today, -1)].some((date) => {
    if (!quiet.days.includes(new Date(`${date}T00:00:00Z`).getUTCDay())) return false;
    const start = instantOf(date, quiet.start);
    const lasts = (minutesOf(quiet.end) - minutesOf(quiet.start) + 24 * 60) % (24 * 60);
    return at >= start && at < start + lasts * MINUTE;
  });
}

/** Whether a reminder rings, or only shows a notification. */
export function alarmKind(alarm: {
  reminder: Reminder;
  at: number;
  /** Set by the person it is for. */
  own: boolean;
  alwaysRings: boolean;
  quietHours: QuietHours | null;
}): 'alarm' | 'notification' {
  if (alarm.reminder === 'notification') return 'notification';
  if (alarm.reminder === 'urgent' || alarm.own || alarm.alwaysRings) return 'alarm';
  return isQuiet(alarm.quietHours, alarm.at) ? 'notification' : 'alarm';
}
