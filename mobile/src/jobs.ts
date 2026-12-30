import type { Schedule } from '@bluetape/core/schedule';
import type { WorkInput } from './api';
import { JOB_DRAWINGS } from './drawings';

export type JobId = keyof typeof JOB_DRAWINGS;

interface Job {
  schedule: Schedule;
  /** `HH:MM`, or null for any time that day. */
  time: string | null;
}

const daily: Schedule = { frequency: 'daily', daysOfWeek: null, dayOfMonth: null };
/** 0 = Sunday. */
const weekly = (...daysOfWeek: number[]): Schedule => ({
  frequency: 'weekly',
  daysOfWeek,
  dayOfMonth: null,
});

/** Work most homes have, with the days it is usually done. */
export const JOBS: Record<JobId, Job> = {
  cook: { schedule: daily, time: '18:00' },
  laundry: { schedule: weekly(1, 4), time: null },
  school: { schedule: weekly(1, 2, 3, 4, 5), time: '15:00' },
  bins: { schedule: weekly(2, 5), time: null },
  groceries: { schedule: weekly(6), time: null },
  floor: { schedule: weekly(3, 6), time: null },
  plants: { schedule: weekly(1, 3, 5), time: null },
  pet: { schedule: daily, time: null },
};

export const JOB_IDS = Object.keys(JOBS) as JobId[];

/** The ones offered on an empty Today. */
export const FIRST_JOBS = ['cook', 'laundry', 'school', 'bins'] as const satisfies JobId[];

/** A job as repeating work for one person, named in the language it is added in. */
export const jobWork = (id: JobId, title: string, assigneeId: string): WorkInput => ({
  title,
  note: null,
  assigneeId,
  timeOfDay: JOBS[id].time,
  reminder: null,
  dueDate: null,
  schedule: JOBS[id].schedule,
});
