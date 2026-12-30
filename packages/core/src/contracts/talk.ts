import { z } from 'zod';
import { idSchema } from './common.js';

/**
 * Live talk: one person speaks English and another reads it on their own phone,
 * in their language, while it is spoken. Nothing of it is stored.
 */

/** Languages a talk can be read in. */
export const TALK_LOCALES = ['id', 'my'] as const;
export const talkLocaleSchema = z.enum(TALK_LOCALES);
export type TalkLocale = z.infer<typeof talkLocaleSchema>;

export function talkLocale(locale: string): TalkLocale | null {
  const base = locale.trim().toLowerCase().split(/[-_]/)[0];
  return TALK_LOCALES.find((known) => known === base) ?? null;
}

/** Where speech becomes text: on the speaker's phone, or at a speech service. */
export type TalkListening = 'phone' | 'online';

/** Sound is 16-bit little-endian mono PCM at one of these rates. */
export const TALK_SAMPLE_RATES = [8_000, 16_000, 22_050, 24_000, 44_100, 48_000] as const;

export const startTalkSchema = z.object({ readerId: idSchema });
export type StartTalkInput = z.infer<typeof startTalkSchema>;

export interface TalkPerson {
  userId: string;
  name: string;
}

/** Someone in the family is waiting for the caller to read along. */
export interface TalkInvitation {
  id: string;
  speaker: TalkPerson;
}

/** One spoken sentence. The highest `rev` of a line is the newest. */
export interface TalkLine {
  n: number;
  rev: number;
  text: string;
  /** Lags behind `text` while the sentence is spoken. */
  translation: string | null;
  /** The sentence and its translation won't change any more. */
  final: boolean;
  /** It could not be translated. */
  failed: boolean;
}

/**
 * `quiet`: nothing was said for a while. `limit`: long enough at a stretch.
 * `month`: the family's time for this month is used. `failed`: the speech
 * service did not work.
 */
export type TalkPause = 'stopped' | 'quiet' | 'lost' | 'limit' | 'month' | 'failed';

/** What a family gets each month. Goes with the `allowance_used` error too. */
export interface TalkAllowance {
  minutes: number;
}

export interface TalkState {
  listening: boolean;
  /** Why it is not listening; null before the first word. */
  pause: TalkPause | null;
  readerHere: boolean;
}

export interface TalkSnapshot extends TalkState {
  id: string;
  speaker: TalkPerson;
  reader: TalkPerson;
  locale: TalkLocale;
  listensOn: TalkListening;
  allowance: TalkAllowance;
  lines: TalkLine[];
}

export type TalkServerMessage =
  /** Everything so far, sent on every connection. */
  | { type: 'talk'; talk: TalkSnapshot }
  | { type: 'line'; line: TalkLine }
  | { type: 'state'; state: TalkState }
  | { type: 'ended' }
  /** So a phone notices when the connection is gone. */
  | { type: 'ping' };

/**
 * The speaker's phone sends these. After `start` it adds sound as binary
 * messages, or, if it listens by itself, `words`: the sentence so far, or all of it.
 */
export const talkClientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('start'),
    sampleRate: z.number().refine((rate) => (TALK_SAMPLE_RATES as readonly number[]).includes(rate)),
  }),
  z.object({ type: z.literal('words'), text: z.string().trim().min(1).max(2_000), final: z.boolean() }),
  z.object({ type: z.literal('stop') }),
]);
export type TalkClientMessage = z.infer<typeof talkClientMessageSchema>;

/** The server sends something at least this often. */
export const TALK_PING_MS = 10_000;
