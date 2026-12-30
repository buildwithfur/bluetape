import type {
  TalkClientMessage,
  TalkLine,
  TalkServerMessage,
  TalkSnapshot,
} from '@bluetape/core/contracts/talk';

/** The server says something every ten seconds; this much silence is a lost connection. */
const SILENCE_MS = 25_000;
const CONNECT_MS = 12_000;
const FIRST_RETRY_MS = 500;
const LAST_RETRY_MS = 5_000;
/** Sound kept while there is no connection. Older words are dropped first. */
const KEPT_SECONDS = 20;
const BYTES_PER_SAMPLE = 2;

export interface TalkView {
  talk: TalkSnapshot | null;
  connected: boolean;
  /** The person wants the microphone on. */
  on: boolean;
  ended: boolean;
}

/** The part of a WebSocket this uses. */
export interface TalkSocket {
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
  send: (data: string | ArrayBuffer) => void;
  close: () => void;
}

export interface TalkConnectionOptions {
  open: () => Promise<TalkSocket>;
  /** Whether the talk is still there, asked after a failed connection. */
  exists: () => Promise<boolean>;
  onChange: (view: TalkView) => void;
}

/** Puts a line in its place unless a newer version is already there. */
export function withLine(lines: TalkLine[], line: TalkLine): TalkLine[] {
  const known = lines.find(({ n }) => n === line.n);
  if (!known) return [...lines, line].sort((a, b) => a.n - b.n);
  return known.rev >= line.rev ? lines : lines.map((other) => (other === known ? line : other));
}

type Words = Extract<TalkClientMessage, { type: 'words' }>;

/** One phone's side of a talk. It reconnects by itself until the talk ends. */
export class TalkConnection {
  private view: TalkView = { talk: null, connected: false, on: false, ended: false };
  private readonly options: TalkConnectionOptions;
  private socket: TalkSocket | null = null;
  private retryMs = FIRST_RETRY_MS;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private closed = false;
  private sampleRate = 0;
  private kept: ArrayBuffer[] = [];
  private keptBytes = 0;
  /** The words heard while there is no connection: whole sentences, and one still spoken. */
  private keptWords: Words[] = [];

  constructor(options: TalkConnectionOptions) {
    this.options = options;
    void this.connect();
  }

  /** Turns the microphone on. `sound` and `words` are ignored until then. */
  start(sampleRate: number): void {
    this.sampleRate = sampleRate;
    this.change({ on: true });
    this.say({ type: 'start', sampleRate });
  }

  stop(): void {
    if (!this.view.on) return;
    this.change({ on: false });
    this.forgetKept();
    this.say({ type: 'stop' });
  }

  sound(data: ArrayBuffer): void {
    if (!this.view.on) return;
    if (this.view.connected) return this.socket?.send(data);
    this.kept.push(data);
    this.keptBytes += data.byteLength;
    while (this.keptBytes > this.sampleRate * BYTES_PER_SAMPLE * KEPT_SECONDS) {
      this.keptBytes -= this.kept.shift()?.byteLength ?? this.keptBytes;
    }
  }

  /** For a phone that listens by itself: the sentence so far, or all of it. */
  words(text: string, final: boolean): void {
    if (!this.view.on) return;
    const words: Words = { type: 'words', text, final };
    if (this.view.connected) return this.say(words);
    this.keptWords = [...this.keptWords.filter((kept) => kept.final), words];
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.timer);
    this.socket?.close();
  }

  private change(change: Partial<TalkView>): void {
    this.view = { ...this.view, ...change };
    if (!this.closed) this.options.onChange(this.view);
  }

  private say(message: TalkClientMessage): void {
    if (this.view.connected) this.socket?.send(JSON.stringify(message));
  }

  private forgetKept(): void {
    this.keptWords = [];
    this.kept = [];
    this.keptBytes = 0;
  }

  private waitAtMost(ms: number, then: () => void): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(then, ms);
  }

  private async connect(): Promise<void> {
    let socket: TalkSocket;
    try {
      socket = await this.options.open();
    } catch {
      return this.lost(null);
    }
    if (this.closed) return socket.close();
    this.socket = socket;
    this.waitAtMost(CONNECT_MS, () => this.lost(socket));
    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.waitAtMost(SILENCE_MS, () => this.lost(socket));
    };
    socket.onmessage = ({ data }) => {
      if (this.socket !== socket || typeof data !== 'string') return;
      this.waitAtMost(SILENCE_MS, () => this.lost(socket));
      this.receive(JSON.parse(data) as TalkServerMessage);
    };
    socket.onclose = socket.onerror = () => this.lost(socket);
  }

  private receive(message: TalkServerMessage): void {
    const { talk } = this.view;
    switch (message.type) {
      case 'talk':
        this.retryMs = FIRST_RETRY_MS;
        this.change({ talk: message.talk, connected: true });
        if (this.view.on) {
          this.say({ type: 'start', sampleRate: this.sampleRate });
          for (const sound of this.kept) this.socket?.send(sound);
          for (const words of this.keptWords) this.say(words);
          this.forgetKept();
        }
        break;
      case 'line':
        if (talk) this.change({ talk: { ...talk, lines: withLine(talk.lines, message.line) } });
        break;
      case 'state': {
        if (!talk) break;
        // The server stopped listening, so the microphone goes off too.
        const { listening, pause } = message.state;
        const stopped = !listening && pause !== null;
        this.change({ talk: { ...talk, ...message.state }, ...(stopped ? { on: false } : {}) });
        break;
      }
      case 'ended':
        this.finished();
        break;
      case 'ping':
        break;
    }
  }

  private finished(): void {
    this.change({ ended: true, on: false });
    this.close();
  }

  private lost(socket: TalkSocket | null): void {
    if (this.closed || this.socket !== socket) return;
    clearTimeout(this.timer);
    this.socket = null;
    socket?.close();
    this.change({ connected: false });
    void this.options
      .exists()
      .catch(() => true)
      .then((exists) => {
        if (this.closed) return;
        if (!exists) return this.finished();
        this.timer = setTimeout(() => void this.connect(), this.retryMs);
        this.retryMs = Math.min(this.retryMs * 2, LAST_RETRY_MS);
      });
  }
}
