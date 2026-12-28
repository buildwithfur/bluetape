import { describe, expect, it } from 'vitest';
import type { SyncResponse } from '@bluetape/core/contracts';
import type { Person } from './components/people';
import {
  nextAfter,
  clockParts,
  dayItems,
  groupByPerson,
  nextDay,
  routineItem,
  shiftTime,
  taskItem,
} from './day';

type Task = SyncResponse['tasks'][number];
type Routine = SyncResponse['routines'][number];

const task = (values: Partial<Task>) =>
  ({ id: 't', title: 'Task', note: null, status: 'pending', dueDate: null, assigneeId: null, timeOfDay: null, ...values }) as Task;
const routine = (values: Partial<Routine>) =>
  ({ id: 'r', title: 'Routine', description: null, frequency: 'daily', isDone: false, assigneeId: null, timeOfDay: null, ...values }) as Routine;

const person = (userId: string, you = false) => ({ userId, you }) as Person;

describe('dayItems', () => {
  it('lists work for any time first, then by the clock', () => {
    const items = dayItems({
      tasks: [task({ id: 'dinner', timeOfDay: '18:00' }), task({ id: 'bus', status: 'done' })],
      routines: [routine({ id: 'kids', timeOfDay: '15:00' })],
    });
    expect(items.map((item) => item.key)).toEqual(['task-bus', 'routine-kids', 'task-dinner']);
    expect(items[0]?.done).toBe(true);
  });
});

describe('groupByPerson', () => {
  it('keeps the order of people and puts unassigned work last', () => {
    const items = dayItems({
      tasks: [
        task({ id: 'anyone' }),
        task({ id: 'sara', assigneeId: 'sara' }),
        task({ id: 'left', assigneeId: 'moved-out' }),
        task({ id: 'lina', assigneeId: 'lina' }),
      ],
      routines: [],
    });
    const groups = groupByPerson(items, [person('lina'), person('adam'), person('sara')]);
    expect(groups.map((group) => [group.person?.userId, group.items.map((i) => i.id)])).toEqual([
      ['lina', ['lina']],
      ['sara', ['sara']],
      [undefined, ['anyone', 'left']],
    ]);
  });
});

describe('the day saved work lands on', () => {
  const sunday = '2026-12-27';
  const lands = (values: Partial<Routine>) =>
    nextDay(routineItem(routine({ daysOfWeek: null, dayOfMonth: null, ...values })), sunday);

  it('is the task’s own day, or today when that has passed or was never set', () => {
    expect(nextDay(taskItem(task({ dueDate: '2027-01-15' })), sunday)).toBe('2027-01-15');
    expect(nextDay(taskItem(task({ dueDate: '2026-12-24' })), sunday)).toBe(sunday);
    expect(nextDay(taskItem(task({})), sunday)).toBe(sunday);
  });

  it('is the next day a repeat falls on', () => {
    expect(lands({ frequency: 'daily' })).toBe(sunday);
    expect(lands({ frequency: 'weekly', daysOfWeek: [2, 5] })).toBe('2026-12-29');
    expect(lands({ frequency: 'weekly', daysOfWeek: [0] })).toBe(sunday);
    expect(lands({ frequency: 'weekdays' })).toBe('2026-12-28');
    expect(lands({ frequency: 'monthly', dayOfMonth: 1 })).toBe('2027-01-01');
  });

  it('is found even across short months', () => {
    const item = routineItem(routine({ frequency: 'monthly', dayOfMonth: 31 }));
    expect(nextDay(item, '2027-02-01')).toBe('2027-03-31');
  });
});

describe('what comes next', () => {
  const bins = routineItem(
    routine({ frequency: 'weekly', daysOfWeek: [2, 5], isActive: true }),
  );

  it('is the first work after the day, today’s own left out', () => {
    expect(nextAfter([bins], '2026-12-28')?.date).toBe('2026-12-29');
    expect(nextAfter([bins], '2026-12-29')?.date).toBe('2027-01-01');
  });

  it('is nothing for paused work, or none', () => {
    expect(nextAfter([{ ...bins, paused: true }], '2026-12-28')).toBeNull();
    expect(nextAfter([], '2026-12-28')).toBeNull();
  });
});

describe('times', () => {
  it('shows a 12-hour clock', () => {
    expect(clockParts('00:05', 'en')).toEqual({ clock: '12:05', half: ' am' });
    expect(clockParts('12:00', 'en')).toEqual({ clock: '12:00', half: ' pm' });
    expect(clockParts('15:30', 'my')).toEqual({ clock: '3:30', half: ' pm' });
  });

  it('shows a 24-hour clock in Indonesian', () => {
    expect(clockParts('18:00', 'id')).toEqual({ clock: '18.00', half: '' });
    expect(clockParts('07:05', 'id')).toEqual({ clock: '07.05', half: '' });
  });

  it('moves in steps and stops at the ends of the day', () => {
    expect(shiftTime('15:00', 15)).toBe('15:15');
    expect(shiftTime('15:00', -15)).toBe('14:45');
    expect(shiftTime('00:00', -15)).toBe('00:00');
    expect(shiftTime('23:45', 15)).toBe('23:45');
  });
});
