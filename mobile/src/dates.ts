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

/** Adds (or subtracts) whole days to a `YYYY-MM-DD` date. */
export function addDays(date: string, days: number): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

/** The seven dates of the week that holds this one, Monday first. */
export function weekOf(date: string): string[] {
  const sinceMonday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, index) => addDays(date, index - sinceMonday));
}

/** `Monday` or `Mon`, in the app's language where the phone knows it. */
export function weekdayName(
  date: string,
  locale: string,
  weekday: 'long' | 'short' = 'long',
): string {
  return new Intl.DateTimeFormat([locale, 'en'], {
    timeZone: SG_TIME_ZONE,
    weekday,
  }).format(new Date(`${date}T12:00:00+08:00`));
}

/** `9 Nov`, in the app's language where the phone knows it. */
export function shortDate(date: string, locale: string): string {
  return new Intl.DateTimeFormat([locale === 'en' ? 'en-GB' : locale, 'en-GB'], {
    timeZone: SG_TIME_ZONE,
    day: 'numeric',
    month: 'short',
  }).format(new Date(`${date}T12:00:00+08:00`));
}

export function formatTimeInSingapore(ms: number): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: SG_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(ms));
}

export function formatShortDateInSingapore(ms: number): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: SG_TIME_ZONE,
    day: 'numeric',
    month: 'short',
  }).format(new Date(ms));
}
