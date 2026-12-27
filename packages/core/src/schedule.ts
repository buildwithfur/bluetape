import type { Routine } from './contracts/today.js';

/**
 * When repeating work falls due. The API and the phone app both use this, so
 * the day a new task lands on is the day the server lists it.
 */
export type Schedule = Pick<Routine, 'frequency' | 'daysOfWeek' | 'dayOfMonth'>;

/** Longest wait between two due days is 31 January to 31 March. */
const SEARCH_DAYS = 62;

export function isDueOn(schedule: Schedule, date: string): boolean {
  const day = new Date(`${date}T00:00:00Z`);
  const weekday = day.getUTCDay();
  switch (schedule.frequency) {
    case 'daily':
      return true;
    case 'weekdays':
      return weekday >= 1 && weekday <= 5;
    case 'weekly':
      return schedule.daysOfWeek?.includes(weekday) ?? false;
    case 'monthly':
      return schedule.dayOfMonth === day.getUTCDate();
  }
}

/** The first due day on or after `from`. */
export function nextDueDate(schedule: Schedule, from: string): string | null {
  const day = new Date(`${from}T00:00:00Z`);
  for (let offset = 0; offset <= SEARCH_DAYS; offset += 1) {
    const date = day.toISOString().slice(0, 10);
    if (isDueOn(schedule, date)) return date;
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return null;
}
