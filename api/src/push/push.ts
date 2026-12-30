import type { PhoneAlarm } from '@bluetape/core/contracts/alarms';

export interface PushText {
  title: string;
  body: string;
}

export type PushMessage =
  /** Our own code on the phone sets or clears the alarm. */
  | { kind: 'alarm'; alarm: PhoneAlarm; text: PushText }
  /** An ordinary notification. `link` is the screen it opens. */
  | { kind: 'notice'; id: string; text: PushText; link: string; loud: boolean };

export interface PushTarget {
  platform: 'ios' | 'android';
  token: string;
}

/** `gone`: the app was deleted, or its notifications were turned off for good. */
export type PushResult = 'sent' | 'gone' | 'failed';

/** `expiresAt`: a phone that is away until then never gets it. */
export type SendPush = (
  target: PushTarget,
  message: PushMessage,
  expiresAt: number,
) => Promise<PushResult>;

/** Android shows notices on this channel, which the app makes. */
export const NOTICE_CHANNEL = 'family_notices';

export const TIME_LIMIT_MS = 10_000;
