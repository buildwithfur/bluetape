import { describe, expect, it } from 'vitest';
import { nextDay } from './day';
import { JOB_IDS, jobWork } from './jobs';

describe('common jobs', () => {
  it('fall on their suggested day and belong to the person', () => {
    const bins = jobWork('bins', 'Take out the bins', 'sara');
    expect(bins).toMatchObject({ title: 'Take out the bins', assigneeId: 'sara' });
    // Monday to Tuesday, then on to Friday.
    expect(nextDay(bins, '2026-12-28')).toBe('2026-12-29');
    expect(nextDay(bins, '2026-12-30')).toBe('2027-01-01');
  });

  it('all come up within a week', () => {
    for (const id of JOB_IDS) {
      expect(nextDay(jobWork(id, id, 'sara'), '2026-12-28') <= '2027-01-03').toBe(true);
    }
  });
});
