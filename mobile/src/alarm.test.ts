import type { Alarm } from '@bluetape/core/contracts/alarms';
import { describe, expect, it } from 'vitest';
import { alarmSteps } from './alarm';

const RING_AT = Date.UTC(2026, 11, 30, 9, 30);
const minute = 60_000;

const alarm = (changes: Partial<Alarm> = {}): Alarm => ({
  id: 'a',
  kind: 'alarm',
  title: 'Tidy your room',
  date: '2026-12-30',
  ringAt: RING_AT,
  state: 'on',
  again: true,
  userId: 'adam',
  setBy: 'dad',
  createdAt: RING_AT - 60 * minute,
  doneAt: null,
  phone: 'set',
  events: [{ event: 'set', at: RING_AT - 59 * minute }],
  tells: ['dad'],
  ...changes,
});
const kinds = (one: Alarm, now: number) =>
  alarmSteps(one, now).map(({ kind, end }) => (end ? `${kind} ${end}` : kind));

describe('alarmSteps', () => {
  it('only shows that it was added before it rings', () => {
    expect(kinds(alarm(), RING_AT - minute)).toEqual(['added']);
  });

  it('shows each ring and how it ended', () => {
    const events: Alarm['events'] = [
      { event: 'rang', at: RING_AT },
      { event: 'stopped', at: RING_AT + 5_000 },
      { event: 'rang', at: RING_AT + 2 * minute },
      { event: 'unanswered', at: RING_AT + 7 * minute },
      { event: 'rang', at: RING_AT + 9 * minute },
      { event: 'done', at: RING_AT + 10 * minute },
    ];
    const went = alarm({ events, state: 'done', doneAt: RING_AT + 10 * minute });
    expect(kinds(went, RING_AT + 20 * minute)).toEqual([
      'added',
      'rang snoozed',
      'rangAgain unanswered',
      'rangAgain',
      'done',
    ]);
  });

  it('calls it stopped when it does not ring again', () => {
    const events: Alarm['events'] = [
      { event: 'rang', at: RING_AT },
      { event: 'stopped', at: RING_AT + 5_000 },
    ];
    expect(kinds(alarm({ again: false, events }), RING_AT + minute)).toEqual([
      'added',
      'rang stopped',
    ]);
  });

  it('counts two phones that ring together once', () => {
    const events: Alarm['events'] = [
      { event: 'rang', at: RING_AT },
      { event: 'rang', at: RING_AT + 900 },
    ];
    expect(kinds(alarm({ events }), RING_AT + minute)).toEqual(['added', 'rang']);
  });

  it('says what happened when no phone reported a ring', () => {
    expect(kinds(alarm(), RING_AT + minute)).toEqual(['added', 'waiting']);
    expect(kinds(alarm({ phone: 'none' }), RING_AT + minute)).toEqual(['added', 'notified']);
    expect(kinds(alarm({ kind: 'notification' }), RING_AT + minute)).toEqual(['added', 'notified']);
  });

  it('leaves the ring out for work done before its time', () => {
    const early = alarm({ state: 'done', doneAt: RING_AT - minute });
    expect(kinds(early, RING_AT + minute)).toEqual(['added', 'done']);
  });
});
