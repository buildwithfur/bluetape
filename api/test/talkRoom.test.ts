import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TalkLine, TalkServerMessage } from '@bluetape/core/contracts/talk';
import type { ListenerEvents } from '../src/talk/listener.js';
import { Talks, type Talk, type TalkSocket } from '../src/talk/talks.js';
import type { LiveText } from '../src/talk/translate.js';

interface FakeListener extends ListenerEvents {
  sound: number;
  finished: boolean;
}

let listeners: FakeListener[];
let asked: LiveText[];
let translate: (input: LiveText) => Promise<string>;
let talks: Talks;
let counted: number;
let talk: Talk;

const START = JSON.stringify({ type: 'start', sampleRate: 16_000 });
const STOP = JSON.stringify({ type: 'stop' });
const newest = () => listeners[listeners.length - 1]!;
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

function phone(role: 'speaker' | 'reader') {
  const got: TalkServerMessage[] = [];
  const socket: TalkSocket & { closed: boolean } = {
    closed: false,
    send: (text) => got.push(JSON.parse(text) as TalkServerMessage),
    close() {
      this.closed = true;
    },
  };
  talk.join(role, socket);
  const lines = () => {
    const seen = new Map<number, TalkLine>();
    for (const message of got) {
      const all = message.type === 'talk' ? message.talk.lines : message.type === 'line' ? [message.line] : [];
      for (const line of all) if (line.rev >= (seen.get(line.n)?.rev ?? 0)) seen.set(line.n, line);
    }
    return [...seen.values()];
  };
  const state = () => {
    const last = got.filter((message) => message.type === 'state' || message.type === 'talk').at(-1);
    return last?.type === 'state' ? last.state : last?.type === 'talk' ? last.talk : null;
  };
  return { got, socket, lines, state };
}

/** Keeps sending sound, as a phone does, for `ms`. */
async function sound(ms: number) {
  for (let sent = 0; sent < ms; sent += 1_000) {
    talk.hear(new Uint8Array(3200));
    await pass(1_000);
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  listeners = [];
  asked = [];
  counted = 0;
  translate = async ({ text }) => `my:${text}`;
  talks = new Talks({
    openListener: (_, events) => {
      const listener: FakeListener = { ...events, sound: 0, finished: false };
      listeners.push(listener);
      return {
        send: (data) => void (listener.sound += data.byteLength),
        finish: async () => void (listener.finished = true),
      };
    },
    translate: (input) => {
      asked.push(input);
      return translate(input);
    },
    count: (_, seconds) => void (counted += seconds),
  });
  talk = begin();
});

const begin = (changes: Partial<Parameters<Talks['start']>[0]> = {}) =>
  talks.start({
    familyId: 'home',
    speaker: { userId: 'a', name: 'Ann' },
    reader: { userId: 'b', name: 'Bo' },
    locale: 'my',
    listensOn: 'online',
    allowance: { minutes: 300 },
    secondsLeft: 18_000,
    ...changes,
  });

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('live talk', () => {
  it('shows words while they are spoken and settles on the whole sentence', async () => {
    const reader = phone('reader');
    talk.hear(START);
    newest().onPartial('Give him');
    await pass(100);
    expect(reader.lines()).toMatchObject([{ translation: 'my:Give him', final: false }]);
    newest().onPartial('Give him the medicine');
    newest().onFinal('Give him the medicine after dinner.');
    await pass(1_000);
    expect(reader.lines()).toMatchObject([
      { n: 0, translation: 'my:Give him the medicine after dinner.', final: true, failed: false },
    ]);
  });

  it('translates one version of a sentence at a time, and not too often', async () => {
    let running = 0;
    let most = 0;
    translate = async ({ text }) => {
      most = Math.max(most, (running += 1));
      await new Promise((resolve) => setTimeout(resolve, 400));
      running -= 1;
      return text;
    };
    talk.hear(START);
    for (let word = 1; word <= 30; word += 1) {
      newest().onPartial('word '.repeat(word).trim());
      await pass(100);
    }
    expect(most).toBe(1);
    expect(asked.length).toBeLessThanOrEqual(4);
  });

  it('gives the sentences before as context', async () => {
    talk.hear(START);
    for (const text of ['One.', 'Two.', 'Three.', 'Four.']) newest().onFinal(text);
    await pass(100);
    expect(asked.find(({ text }) => text === 'Four.')).toMatchObject({
      before: ['Two.', 'Three.'],
      locale: 'my',
    });
  });

  it('keeps an older translation from replacing a newer one', async () => {
    const reader = phone('reader');
    translate = async ({ text }) => {
      await new Promise((resolve) => setTimeout(resolve, text === 'Do' ? 3_000 : 100));
      return text;
    };
    talk.hear(START);
    newest().onPartial('Do');
    newest().onFinal('Do not open the door.');
    await pass(2_000);
    expect(reader.lines()[0]).toMatchObject({ final: false });
    await pass(3_000);
    expect(reader.lines()[0]).toMatchObject({ translation: 'Do not open the door.', final: true });
  });

  it('says so when a sentence can’t be translated', async () => {
    const reader = phone('reader');
    translate = () => Promise.reject(new Error('down'));
    talk.hear(START);
    newest().onFinal('Hello.');
    await pass(5_000);
    expect(reader.lines()).toMatchObject([{ failed: true, final: true, translation: null }]);
    expect(asked).toHaveLength(3);
  });

  it('gives a phone that comes back everything it missed', async () => {
    const first = phone('reader');
    talk.hear(START);
    newest().onFinal('One.');
    await pass(100);
    talk.leave('reader', first.socket);
    newest().onFinal('Two.');
    await pass(100);
    expect(phone('reader').lines().map(({ translation }) => translation)).toEqual(['my:One.', 'my:Two.']);
  });

  it('tells the speaker whether the reader is there', () => {
    const speaker = phone('speaker');
    expect(speaker.state()).toMatchObject({ readerHere: false });
    const reader = phone('reader');
    expect(speaker.state()).toMatchObject({ readerHere: true });
    talk.leave('reader', reader.socket);
    expect(speaker.state()).toMatchObject({ readerHere: false });
  });

  it('stops listening after a minute without words, and can start again', async () => {
    const speaker = phone('speaker');
    talk.hear(START);
    await sound(55_000);
    expect(speaker.state()).toMatchObject({ listening: true });
    await sound(8_000);
    expect(speaker.state()).toMatchObject({ listening: false, pause: 'quiet' });
    expect(newest().finished).toBe(true);
    talk.hear(START);
    expect(speaker.state()).toMatchObject({ listening: true, pause: null });
    expect(listeners).toHaveLength(2);
  });

  it('stops listening when the phone goes silent', async () => {
    const speaker = phone('speaker');
    talk.hear(START);
    await pass(12_000);
    expect(speaker.state()).toMatchObject({ listening: false, pause: 'lost' });
  });

  it('stops after half an hour', async () => {
    const speaker = phone('speaker');
    talk.hear(START);
    for (let minute = 0; minute <= 30; minute += 1) {
      newest().onFinal('Still here.');
      await sound(60_000);
    }
    expect(speaker.state()).toMatchObject({ listening: false, pause: 'limit' });
  });

  it('opens a connection again if the service closes a long one, but not a new one', async () => {
    const speaker = phone('speaker');
    talk.hear(START);
    await sound(12_000);
    newest().onLost('speech_closed');
    expect(listeners).toHaveLength(2);
    expect(speaker.state()).toMatchObject({ listening: true });
    newest().onLost('speech_http_403');
    expect(listeners).toHaveLength(2);
    expect(speaker.state()).toMatchObject({ listening: false, pause: 'failed' });
  });

  it('delivers the last sentence before it ends', async () => {
    const reader = phone('reader');
    translate = async ({ text }) => {
      await new Promise((resolve) => setTimeout(resolve, 800));
      return text;
    };
    talk.hear(START);
    newest().onPartial('See you');
    talk.end();
    expect(talks.invitationFor('home', 'b')).toBeNull();
    await pass(500);
    expect(reader.socket.closed).toBe(false);
    await pass(1_500);
    expect(reader.lines()).toMatchObject([{ translation: 'See you', final: true }]);
    expect(reader.got.at(-1)).toEqual({ type: 'ended' });
    expect(reader.socket.closed).toBe(true);
  });

  it('ends once the speaker has been away for two minutes', async () => {
    const speaker = phone('speaker');
    await pass(130_000);
    expect(talks.find(talk.id)).toBe(talk);
    talk.leave('speaker', speaker.socket);
    await pass(130_000);
    expect(talks.find(talk.id)).toBeNull();
  });

  it('invites only its reader, in its family, to the newest talk', () => {
    expect(talks.invitationFor('home', 'b')).toEqual({ id: talk.id, speaker: { userId: 'a', name: 'Ann' } });
    expect(talks.invitationFor('home', 'a')).toBeNull();
    expect(talks.invitationFor('elsewhere', 'b')).toBeNull();
  });

  it('writes down how long it listened, and nothing for the time between', async () => {
    phone('speaker');
    talk.hear(START);
    await sound(30_000);
    talk.hear(STOP);
    await pass(40_000);
    talk.hear(START);
    await sound(10_000);
    talk.end();
    expect(counted).toBe(40);
  });

  it('stops when the month’s time is used, after the sentence', async () => {
    talk = begin({ secondsLeft: 20 });
    const speaker = phone('speaker');
    talk.hear(START);
    await sound(15_000);
    newest().onPartial('Please feed the children');
    await sound(15_000);
    expect(speaker.state()).toMatchObject({ listening: true });
    newest().onFinal('Please feed the children first.');
    await sound(2_000);
    expect(speaker.state()).toMatchObject({ listening: false, pause: 'month' });
    talk.hear(START);
    expect(speaker.state()).toMatchObject({ listening: false, pause: 'month' });
    expect(listeners).toHaveLength(1);
  });

  it('ignores anything it doesn’t know', () => {
    for (const data of ['', 'null', '{"type":"start","sampleRate":1}', '{"type":"sing"}']) talk.hear(data);
    talk.hear(new Uint8Array(3));
    expect(listeners).toHaveLength(0);
  });
});

describe('live talk when the phone listens', () => {
  const words = (text: string, final = false) => talk.hear(JSON.stringify({ type: 'words', text, final }));

  beforeEach(() => {
    talk = begin({ listensOn: 'phone' });
  });

  it('translates the words it sends, and opens no speech service', async () => {
    const reader = phone('reader');
    talk.hear(START);
    words('Give him');
    words('Give him the medicine.', true);
    words('Then');
    await pass(2_000);
    expect(reader.lines()).toMatchObject([
      { translation: 'my:Give him the medicine.', final: true },
      { translation: 'my:Then', final: false },
    ]);
    expect(listeners).toHaveLength(0);
  });

  it('ignores words while it is not listening', async () => {
    const reader = phone('reader');
    words('Too early.', true);
    talk.hear(START);
    talk.hear(STOP);
    words('Too late.', true);
    await pass(1_000);
    expect(reader.lines()).toEqual([]);
  });

  it('ends the sentence it was in when it stops', async () => {
    const reader = phone('reader');
    talk.hear(START);
    words('See you');
    talk.hear(STOP);
    await pass(1_000);
    expect(reader.lines()).toMatchObject([{ translation: 'my:See you', final: true }]);
  });

  it('allows silence, but not a phone that is gone', async () => {
    const speaker = phone('speaker');
    const reader = phone('reader');
    talk.hear(START);
    await pass(30_000);
    expect(speaker.state()).toMatchObject({ listening: true });
    talk.leave('speaker', speaker.socket);
    await pass(12_000);
    expect(reader.state()).toMatchObject({ listening: false, pause: 'lost' });
  });

  it('stops after a minute without words', async () => {
    const speaker = phone('speaker');
    talk.hear(START);
    await pass(62_000);
    expect(speaker.state()).toMatchObject({ listening: false, pause: 'quiet' });
  });
});
