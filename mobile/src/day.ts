import type { FamilyMember, SyncResponse } from '@bluetape/core/contracts';
import { plainText } from './text';

/** One line on a day's list. Tasks and routines look the same to the person doing them. */
export interface DayItem {
  key: string;
  kind: 'task' | 'routine';
  id: string;
  title: string;
  detail: string | null;
  frequency: SyncResponse['routines'][number]['frequency'] | null;
  done: boolean;
  assigneeId: string | null;
  time: string | null;
  /** The day it was due, when that day has passed. */
  overdueSince: string | null;
}

export interface Day {
  anyTime: DayItem[];
  setTime: DayItem[];
}

/** Splits a day into work with no time and work at a set time, earliest first. */
export function buildDay(
  sync: Pick<SyncResponse, 'date' | 'tasks' | 'routines'>,
  include: (item: DayItem) => boolean = () => true,
): Day {
  const items: DayItem[] = [
    ...sync.routines.map((routine) => ({
      key: `routine-${routine.id}`,
      kind: 'routine' as const,
      id: routine.id,
      title: plainText(routine.title),
      detail: routine.description && plainText(routine.description),
      frequency: routine.frequency,
      done: routine.isDone,
      assigneeId: routine.assigneeId,
      time: routine.timeOfDay,
      overdueSince: null,
    })),
    ...sync.tasks.map((task) => ({
      key: `task-${task.id}`,
      kind: 'task' as const,
      id: task.id,
      title: plainText(task.title),
      detail: task.note && plainText(task.note),
      frequency: null,
      done: task.status === 'done',
      assigneeId: task.assigneeId,
      time: task.timeOfDay,
      overdueSince: task.dueDate && task.dueDate < sync.date ? task.dueDate : null,
    })),
  ].filter(include);

  return {
    anyTime: items.filter((item) => !item.time),
    setTime: items
      .filter((item) => item.time)
      .sort((a, b) => (a.time ?? '').localeCompare(b.time ?? '')),
  };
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

/** `15:00` becomes `3:00` and `pm`, so the two can be drawn at different sizes. */
export function clockParts(time: string): { clock: string; half: 'am' | 'pm' } {
  const [hours, mins] = time.split(':') as [string, string];
  const hour = Number(hours);
  return { clock: `${hour % 12 || 12}:${mins}`, half: hour < 12 ? 'am' : 'pm' };
}
