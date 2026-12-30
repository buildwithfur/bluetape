import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { alarmKind, instantOf, isQuiet } from '../src/lib/alarmRules.js';
import { alarmTime } from '../src/lib/alarmText.js';
import { apnsRequest } from '../src/push/apns.js';
import { createFcm } from '../src/push/fcm.js';
import type { PushMessage } from '../src/push/push.js';

// 2026-11-06 is a Friday.
const at = (time: string, date = '2026-11-06') => instantOf(date, time);
const OFFICE = { start: '09:00', end: '18:00', days: [1, 2, 3, 4, 5] };
const NIGHT = { start: '22:00', end: '07:00', days: [5] };

describe('quiet hours', () => {
  it('counts the start and not the end', () => {
    expect(isQuiet(OFFICE, at('08:59'))).toBe(false);
    expect(isQuiet(OFFICE, at('09:00'))).toBe(true);
    expect(isQuiet(OFFICE, at('17:59'))).toBe(true);
    expect(isQuiet(OFFICE, at('18:00'))).toBe(false);
  });

  it('leaves other days alone', () => {
    expect(isQuiet(OFFICE, at('10:00', '2026-11-07'))).toBe(false);
    expect(isQuiet(null, at('10:00'))).toBe(false);
  });

  it('runs past midnight from the day it starts on', () => {
    expect(isQuiet(NIGHT, at('23:00'))).toBe(true);
    expect(isQuiet(NIGHT, at('06:59', '2026-11-07'))).toBe(true);
    expect(isQuiet(NIGHT, at('07:00', '2026-11-07'))).toBe(false);
    expect(isQuiet(NIGHT, at('06:00'))).toBe(false);
  });
});

describe('what a reminder does', () => {
  const alarm = {
    reminder: 'alarm' as const,
    at: at('10:00'),
    own: false,
    alwaysRings: false,
    quietHours: OFFICE,
  };
  it.each([
    ['is quiet in quiet hours', {}, 'notification'],
    ['rings outside them', { at: at('19:00') }, 'alarm'],
    ['rings when urgent', { reminder: 'urgent' as const }, 'alarm'],
    ['rings when you set it yourself', { own: true }, 'alarm'],
    ['rings for someone whose alarms always ring', { alwaysRings: true }, 'alarm'],
    ['never rings as a notification', { reminder: 'notification' as const, alwaysRings: true }, 'notification'],
  ])('%s', (_name, change, kind) => {
    expect(alarmKind({ ...alarm, ...change })).toBe(kind);
  });
});

it('says when, with the weekday if it is not today', () => {
  expect(alarmTime(at('18:00'), 'en', at('09:00'))).toBe('6:00 pm');
  expect(alarmTime(at('18:00', '2026-11-07'), 'en', at('09:00'))).toMatch(/^Sat/);
  expect(alarmTime(at('18:00'), 'id', at('09:00'))).toBe('18.00');
});

const ALARM: PushMessage = {
  kind: 'alarm',
  text: { title: 'Cook', body: 'Alarm, 6:00 pm' },
  alarm: {
    id: 'A',
    revision: 1,
    action: 'set',
    title: 'Cook',
    from: null,
    ringAt: at('18:00'),
    again: null,
    labels: { done: 'It’s done', stop: 'Stop' },
  },
};
const NOTICE: PushMessage = {
  kind: 'notice',
  id: 'A-due',
  text: { title: 'Cook', body: '' },
  link: '/tasks/1',
  loud: true,
};

describe('pushes', () => {
  it('wakes the iPhone extension for an alarm, without a sound', () => {
    const { headers, body } = apnsRequest(ALARM, 'app', 5_000);
    expect(headers).toMatchObject({ 'apns-topic': 'app', 'apns-expiration': '5' });
    expect(body.aps).toMatchObject({ 'mutable-content': 1, 'interruption-level': 'passive' });
    expect(body).toMatchObject({ alarm: { id: 'A' } });
    expect(apnsRequest(NOTICE, 'app', 0).body.aps).toMatchObject({ sound: 'default' });
  });

  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const account = JSON.stringify({
    project_id: 'p',
    client_email: 'a@b.c',
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    token_uri: 'https://token.test/',
  });
  const google = (answer: () => Response) => {
    const calls: Array<{ url: string; body: string }> = [];
    const request = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: String(init.body) });
      return url === 'https://token.test/' ? Response.json({ access_token: 't' }) : answer();
    }) as unknown as typeof fetch;
    return { calls, send: createFcm(account, request) };
  };

  it('sends Android alarms as data only, and signs in once', async () => {
    const { calls, send } = google(() => Response.json({}));
    expect(await send('phone', ALARM, Date.now() + 60_000)).toBe('sent');
    expect(await send('phone', NOTICE, Date.now() + 60_000)).toBe('sent');
    expect(calls.map(({ url }) => new URL(url).host)).toEqual([
      'token.test',
      'fcm.googleapis.com',
      'fcm.googleapis.com',
    ]);
    const { message } = JSON.parse(calls[1]!.body);
    expect(message.notification).toBeUndefined();
    expect(JSON.parse(message.data.alarm).id).toBe('A');
    expect(message.android.priority).toBe('HIGH');
  });

  it('tells a deleted app from a refusal', async () => {
    const gone = google(() => new Response('UNREGISTERED', { status: 404 }));
    expect(await gone.send('phone', ALARM, 0)).toBe('gone');
    const refused = google(() => new Response('no', { status: 403 }));
    await expect(refused.send('phone', ALARM, 0)).rejects.toThrow('403');
  });
});
