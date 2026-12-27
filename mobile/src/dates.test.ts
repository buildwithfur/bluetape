import { describe, expect, it } from 'vitest';
import { todayInSingapore, weekOf } from './dates';

describe('weekOf', () => {
  it('runs Monday to Sunday, across the year end', () => {
    const week = [
      '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31',
      '2027-01-01', '2027-01-02', '2027-01-03',
    ];
    expect(weekOf('2026-12-28')).toEqual(week);
    expect(weekOf('2026-12-31')).toEqual(week);
    expect(weekOf('2027-01-03')).toEqual(week);
  });

  it('is already the new week early on Monday in Singapore, when UTC is still Sunday', () => {
    const early = new Date('2026-12-27T23:30:00Z');
    expect(weekOf(todayInSingapore(early))[0]).toBe('2026-12-28');
  });
});
