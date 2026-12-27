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

/** `Monday`, in the app's language where the phone knows it. */
export function weekdayName(date: string, locale: string): string {
  return new Intl.DateTimeFormat([locale, 'en'], {
    timeZone: SG_TIME_ZONE,
    weekday: 'long',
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
