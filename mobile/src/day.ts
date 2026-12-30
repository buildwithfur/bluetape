import type { FamilyMember, Routine, SyncResponse, Task } from '@bluetape/core/contracts';
import type { Reminder } from '@bluetape/core/contracts/today';
import { nextDueDate, type Schedule } from '@bluetape/core/schedule';
import type { Person } from './components/people';
import { addDays, WEEKDAYS } from './dates';
import { plainText } from './text';

export type WorkKind = 'task' | 'routine';

/** One line on a list. A one-off task and a repeating routine are both just work to do. */
export interface WorkItem {
  key: string;
  kind: WorkKind;
  id: string;
  /** Plain words, for showing. */
  title: string;
  /** As saved, with its links. */
  storedTitle: string;
  titleLocale: string | null;
  note: string | null;
  noteLocale: string | null;
  assigneeId: string | null;
  /** `HH:MM`, or null for any time that day. */
  time: string | null;
  /** What happens at that time. */
  reminder: Reminder | null;
  /** The day a one-off task is for. */
  dueDate: string | null;
  /** When repeating work falls due; null for a one-off. */
  schedule: Schedule | null;
  done: boolean;
  paused: boolean;
}

export const workKey = (kind: WorkKind, id: string): string => `${kind}-${id}`;

export function taskItem(task: Task): WorkItem {
  return {
    key: workKey('task', task.id),
    kind: 'task',
    id: task.id,
    title: plainText(task.title),
    storedTitle: task.title,
    titleLocale: task.titleLocale,
    note: task.note,
    noteLocale: task.noteLocale,
    assigneeId: task.assigneeId,
    time: task.timeOfDay,
    // What was kept on a phone before there were reminders has none.
    reminder: task.reminder ?? null,
    dueDate: task.dueDate,
    schedule: null,
    done: task.status === 'done',
    paused: false,
  };
}

export function routineItem(routine: Routine, done = false): WorkItem {
  return {
    key: workKey('routine', routine.id),
    kind: 'routine',
    id: routine.id,
    title: plainText(routine.title),
    storedTitle: routine.title,
    titleLocale: routine.titleLocale,
    note: routine.description,
    noteLocale: routine.descriptionLocale,
    assigneeId: routine.assigneeId,
    time: routine.timeOfDay,
    reminder: routine.reminder ?? null,
    dueDate: null,
    schedule: routine,
    done,
    paused: !routine.isActive,
  };
}

const byTime = (a: WorkItem, b: WorkItem) => (a.time ?? '').localeCompare(b.time ?? '');

/** Everything on one day: work for any time first, then by the clock. */
export function dayItems(sync: Pick<SyncResponse, 'tasks' | 'routines'>): WorkItem[] {
  return [
    ...sync.tasks.map(taskItem),
    ...sync.routines.map((routine) => routineItem(routine, routine.isDone)),
  ].sort(byTime);
}

/** The next day some work is on the list. Unfinished work stays on today's. */
export function nextDay(item: Pick<WorkItem, 'schedule' | 'dueDate'>, today: string): string {
  if (item.schedule) return nextDueDate(item.schedule, today) ?? today;
  return item.dueDate && item.dueDate > today ? item.dueDate : today;
}

/** Whichever comes up first, first. */
export function byNextDay(items: WorkItem[], today: string): WorkItem[] {
  return [...items].sort(
    (a, b) => nextDay(a, today).localeCompare(nextDay(b, today)) || byTime(a, b),
  );
}

/** What comes up first after `day`, and when. */
export function nextAfter(items: WorkItem[], day: string): { item: WorkItem; date: string } | null {
  const upcoming = items.flatMap((item) => {
    if (item.paused) return [];
    const date = item.schedule
      ? nextDueDate(item.schedule, addDays(day, 1))
      : item.dueDate && item.dueDate > day
        ? item.dueDate
        : null;
    return date ? [{ item, date }] : [];
  });
  return (
    upcoming.sort((a, b) => a.date.localeCompare(b.date) || byTime(a.item, b.item))[0] ?? null
  );
}

export interface PersonGroup {
  person: Person | null;
  items: WorkItem[];
}

/** One group a person, in the order given, then work that is anyone's. */
export function groupByPerson(items: WorkItem[], people: Person[]): PersonGroup[] {
  const known = new Set(people.map((person) => person.userId));
  return [
    ...people.map((person) => ({
      person,
      items: items.filter((item) => item.assigneeId === person.userId),
    })),
    {
      person: null,
      items: items.filter((item) => !item.assigneeId || !known.has(item.assigneeId)),
    },
  ].filter((group) => group.items.length > 0);
}

/** The weekdays repeating work falls on; null when it goes by the month. */
export function scheduleDays(schedule: Schedule): number[] | null {
  switch (schedule.frequency) {
    case 'daily':
      return WEEKDAYS;
    case 'weekdays':
      return [1, 2, 3, 4, 5];
    case 'weekly':
      return schedule.daysOfWeek ?? [];
    case 'monthly':
      return null;
  }
}

/** Members in the order they joined, so each keeps the same tape colour. */
export function byJoinDate(members: FamilyMember[]): FamilyMember[] {
  return [...members].sort((a, b) => a.joinedAt - b.joinedAt || a.id.localeCompare(b.id));
}

const DAY_MINUTES = 24 * 60;

/** Moves an `HH:MM` time by some minutes, stopping at the ends of the day. */
export function shiftTime(time: string, minutes: number): string {
  const [hours, mins] = time.split(':').map(Number) as [number, number];
  const total = Math.min(DAY_MINUTES - 15, Math.max(0, hours * 60 + mins + minutes));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * `15:00` becomes `3:00` and ` pm`, so the two can be drawn at different sizes. Indonesian has no
 * halves: it is `15.00`.
 */
export function clockParts(time: string, language: string): { clock: string; half: string } {
  const [hours, mins] = time.split(':') as [string, string];
  if (language === 'id') return { clock: `${hours}.${mins}`, half: '' };
  const hour = Number(hours);
  return { clock: `${hour % 12 || 12}:${mins}`, half: hour < 12 ? ' am' : ' pm' };
}
