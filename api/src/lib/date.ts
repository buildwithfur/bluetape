/**
 * Asia/Singapore calendar helpers.
 *
 * "Today" is always client-computed; these helpers exist for defaults and for
 * turning a `YYYY-MM-DD` calendar date into the UTC instant window that the
 * stored `boughtAt` / `completedAt` millisecond values fall into.
 */

const SINGAPORE_OFFSET = '+08:00';
const DAY_MS = 24 * 60 * 60 * 1000;

const SINGAPORE_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Singapore',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function toIsoDate(year: string, month: string, day: string): string {
  return `${year}-${month}-${day}`;
}

/** The current Singapore calendar date as `YYYY-MM-DD`. */
export function singaporeToday(now: number | Date = Date.now()): string {
  const parts = SINGAPORE_DATE.formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((candidate) => candidate.type === type)?.value ?? '';

  return toIsoDate(part('year'), part('month'), part('day'));
}

/**
 * UTC instant bounds for a Singapore calendar date: `[start, end)`.
 * Throws for a value that is not a real `YYYY-MM-DD` date.
 */
export function singaporeDayBounds(date: string): {
  start: number;
  end: number;
} {
  const calendar = new Date(`${date}T00:00:00Z`);
  const start = Date.parse(`${date}T00:00:00${SINGAPORE_OFFSET}`);
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(calendar.getTime()) ||
    calendar.toISOString().slice(0, 10) !== date
  ) {
    throw new Error(`Invalid calendar date: ${date}`);
  }
  return { start, end: start + DAY_MS };
}

export interface CalendarParts {
  year: number;
  month: number;
  day: number;
  /** 0 = Sunday, matching `Date.getUTCDay`. */
  dayOfWeek: number;
  dayOfMonth: number;
}

/**
 * Calendar fields for a `YYYY-MM-DD` date. Parsed as UTC so the calendar date
 * is not shifted by the server's local timezone.
 */
export function calendarParts(date: string): CalendarParts {
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime())) {
    throw new Error(`Invalid calendar date: ${date}`);
  }
  return {
    year: parsed.getUTCFullYear(),
    month: parsed.getUTCMonth() + 1,
    day: parsed.getUTCDate(),
    dayOfWeek: parsed.getUTCDay(),
    dayOfMonth: parsed.getUTCDate(),
  };
}

/** Adds (or subtracts) whole calendar days to a `YYYY-MM-DD` date. */
export function addCalendarDays(date: string, days: number): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}
