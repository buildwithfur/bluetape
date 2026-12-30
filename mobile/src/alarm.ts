import type { Alarm } from '@bluetape/core/contracts/alarms';
import type { WorkItem } from './day';

export type AlarmStepKind = 'added' | 'notified' | 'rang' | 'rangAgain' | 'waiting' | 'done';

/** One line of how an alarm went. */
export interface AlarmStep {
  kind: AlarmStepKind;
  at: number;
  /** How the ringing ended. */
  end?: 'snoozed' | 'stopped' | 'unanswered';
}

/** Two phones of one person ring together. */
const TOGETHER_MS = 30_000;

/** What happened to an alarm, oldest first. */
export function alarmSteps(alarm: Alarm, now = Date.now()): AlarmStep[] {
  const steps: AlarmStep[] = [{ kind: 'added', at: alarm.createdAt }];
  const rings: AlarmStep[] = [];
  for (const { event, at } of alarm.events) {
    const last = rings.at(-1);
    if (event === 'rang') {
      if (last && at - last.at < TOGETHER_MS) continue;
      rings.push({ kind: last ? 'rangAgain' : 'rang', at });
    } else if (event === 'stopped' && last) {
      last.end = alarm.again ? 'snoozed' : 'stopped';
    } else if (event === 'unanswered' && last) {
      last.end ??= 'unanswered';
    }
  }
  steps.push(...rings);

  const doneFirst = alarm.doneAt !== null && alarm.doneAt < alarm.ringAt;
  if (rings.length === 0 && !doneFirst && now >= alarm.ringAt) {
    // A phone that holds the alarm tells how it went once it is answered and has a connection.
    const rings = alarm.kind === 'alarm' && alarm.phone === 'set';
    steps.push({ kind: rings ? 'waiting' : 'notified', at: alarm.ringAt });
  }
  if (alarm.doneAt !== null) steps.push({ kind: 'done', at: alarm.doneAt });
  return steps;
}

/** The reminders of one person, to see when their phone has to catch up. */
export const remindersOf = (items: WorkItem[], userId: string): string =>
  items
    .filter((item) => item.assigneeId === userId && item.reminder && item.time)
    .map((item) => [item.key, item.storedTitle, item.dueDate, item.time, item.reminder, item.done].join())
    .join('\n');
