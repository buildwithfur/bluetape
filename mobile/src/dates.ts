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

/** `FRI · 6 NOV` for the page kicker. */
export function kickerForDate(date: string): string {
  const parsed = new Date(`${date}T12:00:00+08:00`);
  let weekday = '';
  let day = '';
  let month = '';

  for (const part of new Intl.DateTimeFormat('en-GB', {
    timeZone: SG_TIME_ZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).formatToParts(parsed)) {
    if (part.type === 'weekday') weekday = part.value;
    if (part.type === 'day') day = part.value;
    if (part.type === 'month') month = part.value;
  }

  return `${weekday.toUpperCase()} · ${day} ${month.toUpperCase()}`;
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

/** `Due today` / `Due 9 Nov` for task meta. */
export function dueLabel(dueDate: string | null): string | null {
  if (!dueDate) return null;
  if (dueDate === todayInSingapore()) return 'Due today';
  const parsed = new Date(`${dueDate}T12:00:00+08:00`);
  return `Due ${new Intl.DateTimeFormat('en-GB', {
    timeZone: SG_TIME_ZONE,
    day: 'numeric',
    month: 'short',
  }).format(parsed)}`;
}
