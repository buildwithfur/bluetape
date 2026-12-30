import WebSocket from 'ws';
import { envValue } from '../lib/openrouter.js';

/**
 * Turns live speech into English text: ElevenLabs Scribe v3 Live, reached
 * through OpenRouter so it needs no key of its own.
 */
const ENDPOINT = 'wss://openrouter.ai/api/alpha/realtime';
const MODEL = 'elevenlabs/scribe-v3-live';
/** A pause this long ends a sentence. */
const SENTENCE_PAUSE_SECS = '0.8';
const OPEN_TIMEOUT_MS = 10_000;
/** How long the last words may take after the sound stops. */
const FINISH_MS = 2_000;
/** Sound kept while the connection opens, which takes 2 to 4 seconds. */
const MAX_WAITING_BYTES = 3_000_000;

export interface ListenerEvents {
  /** The sentence so far. */
  onPartial: (text: string) => void;
  /** The whole sentence. */
  onFinal: (text: string) => void;
  /** Once, unless `finish` was called. The code is safe to log. */
  onLost: (code: string) => void;
}

export interface Listener {
  send: (sound: Uint8Array) => void;
  /** Resolves when the last words are in and the connection is closed. */
  finish: () => Promise<void>;
}

/** Injected in tests. */
export type OpenListener = (sampleRate: number, events: ListenerEvents) => Listener;

export function openScribe(
  sampleRate: number,
  events: ListenerEvents,
  endpoint = envValue('SPEECH_ENDPOINT') ?? ENDPOINT,
): Listener {
  const url = new URL(endpoint);
  url.search = new URLSearchParams({
    model: MODEL,
    audio_format: `pcm_${sampleRate}`,
    language_code: 'en',
    commit_strategy: 'vad',
    vad_silence_threshold_secs: SENTENCE_PAUSE_SECS,
  }).toString();
  const socket = new WebSocket(url, {
    headers: { Authorization: `Bearer ${envValue('OPENROUTER_API_KEY') ?? ''}` },
    handshakeTimeout: OPEN_TIMEOUT_MS,
  });

  let waiting: Uint8Array[] = [];
  let waitingBytes = 0;
  let done = false;
  let finishing: Promise<void> | null = null;
  let onLastWords = () => undefined as void;

  const lose = (code: string) => {
    if (done) return;
    done = true;
    socket.terminate();
    if (finishing) onLastWords();
    else events.onLost(code);
  };
  const write = (sound: Uint8Array, commit = false) =>
    socket.send(
      JSON.stringify({
        message_type: 'input_audio_chunk',
        audio_base_64: Buffer.from(sound).toString('base64'),
        sample_rate: sampleRate,
        commit,
      }),
    );

  socket.on('open', () => {
    for (const sound of waiting) write(sound);
    waiting = [];
  });
  socket.on('message', (data) => {
    let message: { message_type?: string; text?: string };
    try {
      message = JSON.parse(String(data)) as typeof message;
    } catch {
      return;
    }
    const text = message.text?.trim() ?? '';
    switch (message.message_type) {
      case 'partial_transcript':
        if (text) events.onPartial(text);
        break;
      case 'committed_transcript':
        if (text) events.onFinal(text);
        if (finishing) onLastWords();
        break;
      case 'session_started':
      case 'committed_transcript_with_timestamps':
        break;
      default:
        // Nothing the service says about the speech itself is logged.
        console.warn(
          JSON.stringify({ level: 'warn', msg: 'speech_service', type: message.message_type }),
        );
    }
  });
  socket.on('unexpected-response', (_, response) => lose(`speech_http_${response.statusCode}`));
  socket.on('error', () => lose('speech_connection_error'));
  socket.on('close', () => lose('speech_closed'));

  return {
    send(sound) {
      if (done || finishing) return;
      if (socket.readyState === WebSocket.OPEN) return write(sound);
      waitingBytes += sound.byteLength;
      if (waitingBytes > MAX_WAITING_BYTES) return lose('speech_too_slow');
      waiting.push(sound);
    },
    finish() {
      finishing ??= new Promise<void>((resolve) => {
        const timer = setTimeout(() => onLastWords(), FINISH_MS + (socket.readyState === WebSocket.OPEN ? 0 : OPEN_TIMEOUT_MS));
        onLastWords = () => {
          clearTimeout(timer);
          done = true;
          socket.close();
          resolve();
        };
        if (done) return onLastWords();
        // Half a second of silence, then "that was all".
        const commit = () => write(new Uint8Array(sampleRate), true);
        if (socket.readyState === WebSocket.OPEN) commit();
        else socket.once('open', commit);
      });
      return finishing;
    },
  };
}
