import type { TalkLine, TalkServerMessage, TalkSnapshot } from '@bluetape/core/contracts/talk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TalkConnection, withLine, type TalkSocket, type TalkView } from './talkConnection';

const line = (n: number, rev: number, translation = `${n}.${rev}`): TalkLine => ({
  n, rev, text: 'x', translation, final: false, failed: false,
});
const snapshot = (lines: TalkLine[] = []): TalkServerMessage => ({
  type: 'talk',
  talk: { id: 't', locale: 'my', listening: false, pause: null, readerHere: true, lines } as unknown as TalkSnapshot,
});

class FakeSocket implements TalkSocket {
  onopen: TalkSocket['onopen'] = null;
  onmessage: TalkSocket['onmessage'] = null;
  onclose: TalkSocket['onclose'] = null;
  onerror: TalkSocket['onerror'] = null;
  sent: Array<string | ArrayBuffer> = [];
  closed = false;
  send(data: string | ArrayBuffer) {
    this.sent.push(data);
  }
  close() {
    this.closed = true;
  }
  get(message: TalkServerMessage) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
}

let sockets: FakeSocket[];
let view: TalkView;
let exists: boolean;
let connection: TalkConnection;
const newest = () => sockets[sockets.length - 1]!;
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(async () => {
  vi.useFakeTimers();
  sockets = [];
  exists = true;
  connection = new TalkConnection({
    open: async () => {
      sockets.push(new FakeSocket());
      return newest();
    },
    exists: async () => exists,
    onChange: (next) => (view = next),
  });
  await pass(0);
  newest().get(snapshot());
});
afterEach(() => vi.useRealTimers());

describe('withLine', () => {
  it('keeps the newest version of each line, in order', () => {
    const lines = [line(1, 1), line(0, 3), line(0, 2), line(1, 2)].reduce(withLine, [] as TalkLine[]);
    expect(lines.map(({ translation }) => translation)).toEqual(['0.3', '1.2']);
  });
});

describe('TalkConnection', () => {
  it('sends sound only while the microphone is on', () => {
    connection.sound(new ArrayBuffer(2));
    connection.start(16_000);
    connection.sound(new ArrayBuffer(4));
    connection.stop();
    connection.sound(new ArrayBuffer(6));
    expect(newest().sent).toEqual([
      '{"type":"start","sampleRate":16000}',
      new ArrayBuffer(4),
      '{"type":"stop"}',
    ]);
  });

  it('comes back after a lost connection and sends what was said meanwhile', async () => {
    connection.start(16_000);
    newest().onclose?.();
    expect(view).toMatchObject({ connected: false, on: true });
    connection.sound(new ArrayBuffer(4));
    await pass(600);
    expect(sockets).toHaveLength(2);
    newest().get(snapshot([line(0, 5)]));
    expect(view).toMatchObject({ connected: true, talk: { lines: [{ rev: 5 }] } });
    expect(newest().sent).toEqual(['{"type":"start","sampleRate":16000}', new ArrayBuffer(4)]);
  });

  it('sends the words it heard while there was no connection', async () => {
    connection.words('Too early.', true);
    connection.start(16_000);
    connection.words('Please', false);
    newest().onclose?.();
    for (const [text, final] of [['Please take', false], ['Please take this.', true], ['And', false], ['And that', false]] as const) {
      connection.words(text, final);
    }
    await pass(600);
    newest().get(snapshot());
    const heard = sockets.map(({ sent }) => sent.map((data) => JSON.parse(data as string).text));
    expect(heard).toEqual([[undefined, 'Please'], [undefined, 'Please take this.', 'And that']]);
  });

  it('keeps only the last twenty seconds of sound', async () => {
    connection.start(16_000);
    newest().onclose?.();
    for (let second = 0; second < 30; second += 1) connection.sound(new ArrayBuffer(32_000));
    await pass(600);
    newest().get(snapshot());
    expect(newest().sent).toHaveLength(21);
  });

  it('notices a connection that went silent', async () => {
    await pass(20_000);
    newest().get({ type: 'ping' });
    await pass(20_000);
    expect(view.connected).toBe(true);
    await pass(6_000);
    expect(sockets).toHaveLength(2);
    expect(sockets[0]!.closed).toBe(true);
  });

  it('turns the microphone off when the server stops listening', () => {
    connection.start(16_000);
    newest().get({ type: 'state', state: { listening: true, pause: null, readerHere: true } });
    expect(view.on).toBe(true);
    newest().get({ type: 'state', state: { listening: false, pause: 'quiet', readerHere: true } });
    expect(view.on).toBe(false);
  });

  it('stops trying once the talk is gone', async () => {
    exists = false;
    newest().onclose?.();
    await pass(10_000);
    expect(view.ended).toBe(true);
    expect(sockets).toHaveLength(1);
  });

  it('keeps the text when the talk ends', async () => {
    newest().get({ type: 'line', line: line(0, 1) });
    newest().get({ type: 'ended' });
    await pass(10_000);
    expect(view).toMatchObject({ ended: true, talk: { lines: [{ n: 0 }] } });
    expect(sockets).toHaveLength(1);
  });
});
