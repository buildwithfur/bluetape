import { describe, expect, it } from 'vitest';
import { addDays, dayAndDate, monthCells, monthStart, weekOf } from './dates';

describe('calendar dates', () => {
  it('starts the week on Monday, across a new year', () => {
    expect(weekOf('2027-01-03')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
    expect(weekOf('2026-12-28')[0]).toBe('2026-12-28');
  });

  it('moves by days and months', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(monthStart('2026-12-28', 1)).toBe('2027-01-01');
    expect(monthStart('2027-01-15', -1)).toBe('2026-12-01');
  });

  it('lays a month out under its weekdays', () => {
    const january = monthCells('2027-01-15');
    expect(january.slice(0, 5)).toEqual([null, null, null, null, '2027-01-01']);
    expect(january.filter(Boolean)).toHaveLength(31);
    expect(monthCells('2028-02-01').filter(Boolean)).toHaveLength(29);
  });

  it('writes a day in words', () => {
    expect(dayAndDate('2027-01-15', 'en')).toBe('Fri 15 Jan');
  });
});
