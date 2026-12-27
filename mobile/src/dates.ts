const SG_TIME_ZONE = 'Asia/Singapore';

/** Client-computed Singapore calendar date (`YYYY-MM-DD`). Never let the server decide. */
export function todayInSingapore(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SG_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '';

  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Writes a calendar date in the app's language where the phone knows it. */
function writeDate(date: string, locale: string, format: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat([locale === 'en' ? 'en-GB' : locale, 'en-GB'], {
    timeZone: 'UTC',
    ...format,
  }).format(new Date(`${date}T00:00:00Z`));
}

/** `Monday` */
export const weekdayName = (date: string, locale: string) =>
  writeDate(date, locale, { weekday: 'long' });

/** `Mon` */
export const shortWeekday = (date: string, locale: string) =>
  writeDate(date, locale, { weekday: 'short' });

/** `M` */
export const weekdayInitial = (date: string, locale: string) =>
  writeDate(date, locale, { weekday: 'narrow' });

/** `9 Nov` */
export const shortDate = (date: string, locale: string) =>
  writeDate(date, locale, { day: 'numeric', month: 'short' });

/** `9 November` */
export const longDate = (date: string, locale: string) =>
  writeDate(date, locale, { day: 'numeric', month: 'long' });

/** `Mon 9 Nov` */
export const dayAndDate = (date: string, locale: string) =>
  `${shortWeekday(date, locale)} ${shortDate(date, locale)}`;

/** `November 2026` */
export const monthName = (date: string, locale: string) =>
  writeDate(date, locale, { month: 'long', year: 'numeric' });

// ─── Calendar dates (`YYYY-MM-DD`) ─────────────────────────────────────

export const dayOfMonth = (date: string): number => Number(date.slice(8));

/** 0 = Sunday, as the API counts. */
export const weekdayOf = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay();

export function addDays(date: string, days: number): string {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

/** The seven days, Monday first, of the week `date` is in. */
export function weekOf(date: string): string[] {
  const monday = addDays(date, -((weekdayOf(date) + 6) % 7));
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

/** The first day of the month `months` away from the one `date` is in. */
export function monthStart(date: string, months = 0): string {
  const [year, month] = date.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, month - 1 + months, 1)).toISOString().slice(0, 10);
}

/** Every day of a month, after a gap for each weekday before the 1st. */
export function monthCells(month: string): Array<string | null> {
  const first = monthStart(month);
  const gaps = (weekdayOf(first) + 6) % 7;
  const days = Math.round((Date.parse(monthStart(first, 1)) - Date.parse(first)) / 86_400_000);
  return [
    ...Array.from({ length: gaps }, () => null),
    ...Array.from({ length: days }, (_, index) => addDays(first, index)),
  ];
}

/** Weekday numbers in the order a week is drawn: Monday first. */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0];

/** Any date on a weekday, to write that weekday's name. 1 January 2023 was a Sunday. */
export const sampleDay = (weekday: number): string => `2023-01-0${weekday + 1}`;

export function formatTimeInSingapore(ms: number): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: SG_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(ms));
}
