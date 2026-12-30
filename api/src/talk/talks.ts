import { randomUUID } from 'node:crypto';
import {
  TALK_PING_MS,
  talkClientMessageSchema,
  type TalkAllowance,
  type TalkInvitation,
  type TalkLine,
  type TalkListening,
  type TalkLocale,
  type TalkPause,
  type TalkPerson,
  type TalkServerMessage,
  type TalkState,
} from '@bluetape/core/contracts/talk';
import { ProviderError } from '../lib/openrouter.js';
import type { Listener, ListenerEvents, OpenListener } from './listener.js';
import type { TranslateLive } from './translate.js';

/** A forgotten microphone turns itself off. */
const QUIET_MS = 60_000;
/** The phone sends sound ten times a second; without any it has lost its connection. */
const SOUND_GAP_MS = 10_000;
/** How often the time a family listens is written down. */
const COUNT_MS = 60_000;
/** Listening at a stretch. */
const LISTEN_LIMIT_MS = 30 * 60_000;
/** A speaker who has been away this long isn't coming back. */
const AWAY_MS = 2 * 60_000;
/** The service closes long connections; one that lasted this long is opened again. */
const HELD_MS = 10_000;
const MAX_LINES = 600;
/** Between translations of a sentence that is still being spoken. */
const TRANSLATE_GAP_MS = 700;
const RETRY_GAP_MS = 500;
const MAX_TRIES = 3;
const CONTEXT_LINES = 2;
/** For the last sentence to be heard and translated once a talk ends. */
const LAST_WORDS_MS = 12_000;

export interface TalkSocket {
  send: (text: string) => void;
  close: () => void;
}

export interface TalkOptions {
  openListener: OpenListener;
  translate: TranslateLive;
  /** Adds to the time a family has used this month. */
  count: (familyId: string, seconds: number) => void;
}

interface NewTalk {
  familyId: string;
  speaker: TalkPerson;
  reader: TalkPerson;
  locale: TalkLocale;
  listensOn: TalkListening;
  allowance: TalkAllowance;
  /** What the family has left of it. */
  secondsLeft: number;
}

const log = (msg: string, fields: Record<string, unknown>) =>
  console.log(JSON.stringify({ level: 'info', msg, ...fields }));

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** One person talking to one reader. Everything lives in memory and goes when it ends. */
export class Talk {
  readonly id = randomUUID();
  readonly familyId: string;
  readonly speaker: TalkPerson;
  readonly reader: TalkPerson;
  private readonly locale: TalkLocale;
  private readonly listensOn: TalkListening;
  private readonly allowance: TalkAllowance;
  private secondsLeft: number;
  private readonly lines: TalkLine[] = [];
  /** The ones whose sentence is still being spoken. */
  private readonly spoken = new Set<TalkLine>();
  private readonly sockets = { speaker: new Set<TalkSocket>(), reader: new Set<TalkSocket>() };
  private readonly timer: NodeJS.Timeout;
  private listener: Listener | null = null;
  /** Where the words go that the speaker's phone heard. */
  private phoneHeard: ListenerEvents | null = null;
  /** Ends the sentence the listener is in the middle of. */
  private endSentence = () => undefined as void;
  /** Listeners still sending their last words. */
  private finishing = 0;
  private pause: TalkPause | null = null;
  private sampleRate = 0;
  private startedAt = 0;
  private countedAt = 0;
  private openedAt = 0;
  private soundAt = 0;
  private wordsAt = 0;
  private speakerAt = Date.now();
  private ended = false;

  private readonly options: TalkOptions;
  private readonly onEnd: () => void;

  constructor(talk: NewTalk, options: TalkOptions, onEnd: () => void) {
    this.options = options;
    this.onEnd = onEnd;
    this.familyId = talk.familyId;
    this.speaker = talk.speaker;
    this.reader = talk.reader;
    this.locale = talk.locale;
    this.listensOn = talk.listensOn;
    this.allowance = talk.allowance;
    this.secondsLeft = talk.secondsLeft;
    let pingedAt = Date.now();
    this.timer = setInterval(() => {
      const now = Date.now();
      if (now - pingedAt >= TALK_PING_MS) {
        pingedAt = now;
        this.tell({ type: 'ping' });
      }
      this.check(now);
    }, 1_000);
    this.timer.unref();
  }

  private get state(): TalkState {
    return {
      listening: this.listener !== null,
      pause: this.pause,
      readerHere: this.sockets.reader.size > 0,
    };
  }

  roleOf(userId: string): 'speaker' | 'reader' | null {
    if (userId === this.speaker.userId) return 'speaker';
    return userId === this.reader.userId ? 'reader' : null;
  }

  join(role: 'speaker' | 'reader', socket: TalkSocket): void {
    if (this.ended) {
      socket.send(JSON.stringify({ type: 'ended' } satisfies TalkServerMessage));
      return socket.close();
    }
    this.sockets[role].add(socket);
    const { id, speaker, reader, locale, listensOn, allowance, lines } = this;
    socket.send(
      JSON.stringify({
        type: 'talk',
        talk: { id, speaker, reader, locale, listensOn, allowance, lines, ...this.state },
      } satisfies TalkServerMessage),
    );
    if (role === 'reader') this.tellState();
  }

  leave(role: 'speaker' | 'reader', socket: TalkSocket): void {
    if (!this.sockets[role].delete(socket)) return;
    if (role === 'speaker') this.speakerAt = Date.now();
    else this.tellState();
  }

  /** What the speaker's phone sends. Anything else is ignored. */
  hear(data: string | Uint8Array): void {
    if (this.ended) return;
    if (typeof data !== 'string') {
      this.soundAt = Date.now();
      // Whole samples only, or everything after would be noise.
      if (data.byteLength % 2 === 0) this.listener?.send(data);
      return;
    }
    let json: unknown;
    try {
      json = JSON.parse(data);
    } catch {
      return;
    }
    const message = talkClientMessageSchema.safeParse(json);
    if (!message.success) return;
    switch (message.data.type) {
      case 'start':
        return this.start(message.data.sampleRate);
      case 'words': {
        const { text, final } = message.data;
        return final ? this.phoneHeard?.onFinal(text) : this.phoneHeard?.onPartial(text);
      }
      case 'stop':
        return this.stop('stopped');
    }
  }

  end(): void {
    if (this.ended) return;
    this.stop('stopped');
    this.ended = true;
    clearInterval(this.timer);
    this.onEnd();
    void this.sayGoodbye();
  }

  /** The reader still gets the last sentence. */
  private async sayGoodbye(): Promise<void> {
    const until = Date.now() + LAST_WORDS_MS;
    while ((this.finishing > 0 || this.lines.some((line) => !line.final)) && Date.now() < until) {
      await wait(100);
    }
    this.tell({ type: 'ended' });
    for (const socket of this.everyone()) socket.close();
  }

  private everyone(): TalkSocket[] {
    return [...this.sockets.speaker, ...this.sockets.reader];
  }

  private tell(message: TalkServerMessage): void {
    const text = JSON.stringify(message);
    for (const socket of this.everyone()) socket.send(text);
  }

  private tellState(): void {
    this.tell({ type: 'state', state: this.state });
  }

  private tellLine(line: TalkLine): void {
    line.rev += 1;
    this.tell({ type: 'line', line });
  }

  /** Stops what nobody is using. */
  private check(now: number): void {
    if (this.listener) {
      if (now - this.countedAt >= COUNT_MS) this.count(now);
      if (this.phoneIsGone(now)) this.stop('lost');
      else if (now - this.wordsAt > QUIET_MS) this.stop('quiet');
      else if (now - this.startedAt > LISTEN_LIMIT_MS) this.stop('limit');
      // Nobody is cut off in the middle of a sentence.
      else if (this.timeIsUp(now) && this.spoken.size === 0) this.stop('month');
    }
    if (this.sockets.speaker.size === 0 && now - this.speakerAt > AWAY_MS) this.end();
  }

  private phoneIsGone(now: number): boolean {
    if (this.listensOn === 'online') return now - this.soundAt > SOUND_GAP_MS;
    // A phone that listens by itself has nothing to send in silence.
    return this.sockets.speaker.size === 0 && now - this.speakerAt > SOUND_GAP_MS;
  }

  private timeIsUp(now: number): boolean {
    return (now - this.countedAt) / 1_000 >= this.secondsLeft;
  }

  private count(now: number): void {
    const seconds = Math.round((now - this.countedAt) / 1_000);
    this.countedAt = now;
    this.secondsLeft -= seconds;
    if (seconds > 0) this.options.count(this.familyId, seconds);
  }

  private start(sampleRate: number): void {
    // A phone that came back says so again.
    if (this.listener && this.sampleRate === sampleRate) return;
    if (this.listener) this.stop('stopped');
    if (this.secondsLeft <= 0) return this.pauseWith('month');
    const now = Date.now();
    this.sampleRate = sampleRate;
    this.startedAt = this.countedAt = this.soundAt = this.wordsAt = now;
    this.pause = null;
    this.open();
    this.tellState();
  }

  private open(): void {
    this.openedAt = Date.now();
    // Words that arrive after a stop still belong to their own line.
    let line: TalkLine | null = null;
    const openListener = this.listensOn === 'phone' ? this.hearPhone : this.options.openListener;
    const listener = openListener(this.sampleRate, {
      onPartial: (text) => {
        line = this.write(line, text);
      },
      onFinal: (text) => {
        line = this.write(line, text);
        this.close(line);
        line = null;
      },
      onLost: (code) => {
        this.close(line);
        if (this.listener !== listener) return;
        console.warn(JSON.stringify({ level: 'warn', msg: 'talk_listener_lost', code }));
        this.listener = null;
        if (Date.now() - this.openedAt >= HELD_MS) this.open();
        else {
          this.count(Date.now());
          this.pauseWith('failed');
        }
      },
    });
    this.listener = listener;
    this.endSentence = () => this.close(line);
  }

  /** The speaker's phone does the listening, and sends words. */
  private readonly hearPhone: OpenListener = (_, events) => {
    this.phoneHeard = events;
    return {
      send: () => undefined,
      finish: async () => {
        this.phoneHeard = null;
      },
    };
  };

  private stop(why: TalkPause): void {
    const { listener } = this;
    if (!listener) return;
    this.listener = null;
    this.count(Date.now());
    log('talk_listened', {
      seconds: Math.round((Date.now() - this.startedAt) / 1000),
      on: this.listensOn,
      why,
    });
    this.pauseWith(why);
    const { endSentence } = this;
    this.finishing += 1;
    void listener.finish().then(() => {
      // The service may leave the last sentence open.
      endSentence();
      this.finishing -= 1;
    });
  }

  private pauseWith(why: TalkPause): void {
    this.pause = why;
    this.tellState();
  }

  private write(line: TalkLine | null, text: string): TalkLine | null {
    this.wordsAt = Date.now();
    if (!line) {
      if (this.lines.length >= MAX_LINES) {
        this.stop('limit');
        return null;
      }
      line = { n: this.lines.length, rev: 0, text, translation: null, final: false, failed: false };
      this.lines.push(line);
      this.spoken.add(line);
      this.tellLine(line);
      void this.keepTranslated(line);
    } else if (line.text !== text) {
      line.text = text;
      this.tellLine(line);
    }
    return line;
  }

  private close(line: TalkLine | null): void {
    if (line) this.spoken.delete(line);
  }

  /** One translation at a time, always of the newest words. */
  private async keepTranslated(line: TalkLine): Promise<void> {
    let translated: string | null = null;
    let tries = 0;
    for (;;) {
      const { text } = line;
      const spoken = this.spoken.has(line);
      if (text !== translated) {
        try {
          const before = this.lines
            .slice(Math.max(0, line.n - CONTEXT_LINES), line.n)
            .map((earlier) => earlier.text);
          line.translation = await this.options.translate({ text, before, locale: this.locale });
          translated = text;
          tries = 0;
        } catch (error) {
          tries += 1;
          const code = error instanceof ProviderError ? error.code : 'unknown';
          console.warn(JSON.stringify({ level: 'warn', msg: 'talk_translation_failed', code }));
          if (tries >= MAX_TRIES && !spoken) {
            line.final = line.failed = true;
            return this.tellLine(line);
          }
          await wait(RETRY_GAP_MS);
          continue;
        }
        // The words may have changed, or ended, while this was translated.
        line.final = !this.spoken.has(line) && line.text === translated;
        this.tellLine(line);
      } else if (!spoken) {
        line.final = true;
        this.tellLine(line);
      }
      if (line.final) return;
      await this.moreToSay(line, translated);
    }
  }

  /** Waits for new words, at most as often as the gap allows, or for the sentence to end. */
  private async moreToSay(line: TalkLine, translated: string | null): Promise<void> {
    const notBefore = Date.now() + TRANSLATE_GAP_MS;
    while (this.spoken.has(line) && (Date.now() < notBefore || line.text === translated)) {
      await wait(50);
    }
  }
}

/** Every talk going on in this server. */
export class Talks {
  private readonly talks = new Map<string, Talk>();

  private readonly options: TalkOptions;

  constructor(options: TalkOptions) {
    this.options = options;
  }

  /** A person speaks to one reader at a time, so their earlier talk ends. */
  start(talk: NewTalk): Talk {
    for (const other of [...this.talks.values()]) {
      if (other.speaker.userId === talk.speaker.userId) other.end();
    }
    const started = new Talk(talk, this.options, () => this.talks.delete(started.id));
    this.talks.set(started.id, started);
    return started;
  }

  find(id: string): Talk | null {
    return this.talks.get(id) ?? null;
  }

  /** The newest talk this person can read along with. */
  invitationFor(familyId: string, userId: string): TalkInvitation | null {
    const talk = [...this.talks.values()]
      .reverse()
      .find(({ familyId: family, reader }) => family === familyId && reader.userId === userId);
    return talk ? { id: talk.id, speaker: talk.speaker } : null;
  }
}
