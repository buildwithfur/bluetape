import { describe, expect, it } from 'vitest';
import type { SyncResponse } from '@bluetape/core/contracts';
import { buildDay, clockParts, shiftTime } from './day';

type Task = SyncResponse['tasks'][number];
type Routine = SyncResponse['routines'][number];

const task = (values: Partial<Task>) =>
  ({ id: 't', title: 'Task', note: null, status: 'pending', dueDate: null, assigneeId: null, timeOfDay: null, ...values }) as Task;
const routine = (values: Partial<Routine>) =>
  ({ id: 'r', title: 'Routine', description: null, frequency: 'daily', isDone: false, assigneeId: null, timeOfDay: null, ...values }) as Routine;

describe('buildDay', () => {
  const sync = {
    date: '2026-12-27',
    tasks: [
      task({ id: 'blinds', assigneeId: 'lina' }),
      task({ id: 'dinner', assigneeId: 'lina', timeOfDay: '18:00' }),
      task({ id: 'bus', assigneeId: 'sara', status: 'done' }),
    ],
    routines: [routine({ id: 'kids', assigneeId: 'lina', timeOfDay: '15:00' })],
  };

  it('keeps untimed work apart from set times, earliest first', () => {
    const day = buildDay(sync);
    expect(day.anyTime.map((item) => item.id)).toEqual(['blinds', 'bus']);
    expect(day.setTime.map((item) => item.id)).toEqual(['kids', 'dinner']);
    expect(day.anyTime[1]?.done).toBe(true);
  });

  it('marks only work from an earlier day as overdue', () => {
    const { anyTime } = buildDay({
      date: '2026-12-27',
      tasks: [
        task({ id: 'late', dueDate: '2026-12-26' }),
        task({ id: 'today', dueDate: '2026-12-27' }),
        task({ id: 'someday' }),
      ],
      routines: [],
    });
    expect(anyTime.map((item) => item.overdueSince)).toEqual(['2026-12-26', null, null]);
  });

  it('filters by person', () => {
    const day = buildDay(sync, (item) => item.assigneeId === 'sara');
    expect(day.anyTime.map((item) => item.id)).toEqual(['bus']);
    expect(day.setTime).toEqual([]);
  });
});

describe('times', () => {
  it('shows a 12-hour clock', () => {
    expect(clockParts('00:05')).toEqual({ clock: '12:05', half: 'am' });
    expect(clockParts('12:00')).toEqual({ clock: '12:00', half: 'pm' });
    expect(clockParts('15:30')).toEqual({ clock: '3:30', half: 'pm' });
  });

  it('moves in steps and stops at the ends of the day', () => {
    expect(shiftTime('15:00', 15)).toBe('15:15');
    expect(shiftTime('15:00', -15)).toBe('14:45');
    expect(shiftTime('00:00', -15)).toBe('00:00');
    expect(shiftTime('23:45', 15)).toBe('23:45');
  });
});
