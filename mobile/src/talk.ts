import { AppError } from '@bluetape/core/api';
import type { FamilyMember, SyncResponse } from '@bluetape/core/contracts';
import { talkLocale, TALK_SAMPLE_RATES, type TalkAllowance } from '@bluetape/core/contracts/talk';
import {
  AudioModule,
  setIsAudioActiveAsync,
  useAudioStream,
  type AudioStreamBuffer,
} from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { apiBaseUrl, apiClient, getToken } from './api';
import { listenOnPhone, type PhoneListener } from './phoneListener';
import { TalkConnection, type TalkSocket, type TalkView } from './talkConnection';

const SAMPLE_RATE = 16_000;
/** Bars of loudness on the "Listening" strip. */
export const BARS = 20;

const NOTHING: TalkView = { talk: null, connected: false, on: false, ended: false };

/** React Native's WebSocket takes headers, which the web's type doesn't know. */
type NativeWebSocket = new (
  url: string,
  protocols: string[],
  options: { headers: Record<string, string> },
) => WebSocket;

async function openSocket(path: string): Promise<TalkSocket> {
  const token = await getToken();
  const socket = new (WebSocket as unknown as NativeWebSocket)(
    `${apiBaseUrl.replace(/^http/, 'ws')}${path}`,
    [],
    { headers: { Authorization: `Bearer ${token ?? ''}` } },
  );
  socket.binaryType = 'arraybuffer';
  return socket as unknown as TalkSocket;
}

const talkPath = (id: string) => `/api/v1/talks/${encodeURIComponent(id)}`;

function connect(id: string, onChange: (view: TalkView) => void): TalkConnection {
  const path = `${talkPath(id)}/live`;
  return new TalkConnection({
    open: () => openSocket(path),
    // Asked without a WebSocket, the server refuses a talk it has and can't find one it hasn't.
    exists: () =>
      apiClient.get(path).then(
        () => true,
        (error: unknown) => !(error instanceof AppError && error.status === 404),
      ),
    onChange,
  });
}

/** Whether the signed-in person can talk live to this one. */
export const canTalkTo = (data: SyncResponse, reader: Pick<FamilyMember, 'you' | 'locale'>) =>
  data.features.includes('liveTalk') &&
  !reader.you &&
  talkLocale(data.profile.locale) === null &&
  talkLocale(reader.locale) !== null;

/** Reads along with someone. */
export function useReadTalk(id: string): TalkView {
  const [view, setView] = useState(NOTHING);
  useEffect(() => {
    const connection = connect(id, setView);
    return () => connection.close();
  }, [id]);
  return view;
}

/** From 0 to 1, stretched so that ordinary speech fills most of it. */
function loudness(data: ArrayBuffer): number {
  const samples = new Int16Array(data);
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return Math.min(1, Math.sqrt(sum / Math.max(1, samples.length)) / 4_000);
}

/** `month`: the family's time for this month is used. */
export type TalkProblem = 'failed' | 'microphone' | 'month';

/** Speaks to someone. Listening starts by itself when the reader first joins. */
export function useSpeakTalk(readerId: string) {
  const [view, setView] = useState(NOTHING);
  const [problem, setProblem] = useState<TalkProblem | null>(null);
  const [levels, setLevels] = useState<number[]>([]);
  /** Raised to begin a new talk after one has ended. */
  const [attempt, setAttempt] = useState(0);
  const [refused, setRefused] = useState<TalkAllowance | null>(null);
  const connection = useRef<TalkConnection | null>(null);
  /** The phone's own ears, while it listens by itself. */
  const listener = useRef<PhoneListener | null>(null);
  const onPhone = view.talk?.listensOn === 'phone';

  const { stream } = useAudioStream({
    sampleRate: SAMPLE_RATE,
    channels: 1,
    encoding: 'int16',
    onBuffer: ({ data }: AudioStreamBuffer) => {
      // Sound the phone turns into words by itself never leaves it.
      if (onPhone) listener.current?.push(data);
      else connection.current?.sound(data);
      setLevels((earlier) => [...earlier, loudness(data)].slice(-BARS));
    },
  });

  useEffect(() => {
    let left = false;
    let started: string | null = null;
    // Without a signal, the server ends it after a while by itself.
    const end = () => {
      if (started) void apiClient.delete(talkPath(started)).catch(() => undefined);
    };
    setView(NOTHING);
    setProblem(null);
    const begin = async () => {
      const { granted } = await AudioModule.requestRecordingPermissionsAsync();
      if (left) return;
      if (!granted) return setProblem('microphone');
      const { id } = await apiClient.post<{ id: string }>('/api/v1/talks', { readerId });
      started = id;
      // Left before it began: nobody should be left waiting for it.
      if (left) return end();
      connection.current = connect(id, setView);
    };
    begin().catch((error: unknown) => {
      if (left) return;
      if (error instanceof AppError && error.code === 'allowance_used') {
        setRefused(error.details as TalkAllowance);
        setProblem('month');
      } else setProblem('failed');
    });
    return () => {
      left = true;
      connection.current?.close();
      connection.current = null;
      end();
    };
  }, [readerId, attempt]);

  const stop = useCallback(async () => {
    const { current } = connection;
    const ears = listener.current;
    listener.current = null;
    if (ears) {
      stream.stop();
      await ears.finish();
    }
    current?.stop();
  }, [stream]);

  const talk = async () => {
    if (view.ended) return setAttempt((number) => number + 1);
    try {
      // The microphone first, so that no words are lost once it says "Listening".
      await stream.start();
    } catch {
      return setProblem('microphone');
    }
    // Phones pick a rate of their own if they can't record at the one asked for.
    const rates: readonly number[] = onPhone ? [SAMPLE_RATE] : TALK_SAMPLE_RATES;
    if (!rates.includes(stream.sampleRate)) {
      stream.stop();
      return setProblem('microphone');
    }
    setProblem(null);
    const { current } = connection;
    if (!current) return stream.stop();
    current.start(stream.sampleRate);
    if (onPhone) {
      listener.current = listenOnPhone(
        (text, final) => current.words(text, final),
        () => {
          void stop();
          setProblem('failed');
        },
      );
    }
  };

  const { on } = view;
  useEffect(() => {
    if (!on) return undefined;
    return () => {
      stream.stop();
      void listener.current?.finish();
      listener.current = null;
      setLevels([]);
      // Gives music and other apps their sound back.
      void setIsAudioActiveAsync(false).catch(() => undefined);
    };
  }, [on, stream]);

  // Phones take the microphone away from an app that isn't on screen.
  useEffect(() => {
    const change = AppState.addEventListener('change', (state) => {
      if (state === 'background') void stop();
    });
    return () => change.remove();
  }, [stop]);

  const readerHere = view.talk?.readerHere === true;
  const begun = useRef(-1);
  useEffect(() => {
    if (!readerHere || begun.current === attempt) return;
    begun.current = attempt;
    void talk();
  });

  return {
    view,
    problem,
    levels,
    talk: () => void talk(),
    stop: () => void stop(),
    allowance: refused ?? view.talk?.allowance ?? null,
    retry: () => setAttempt((number) => number + 1),
  };
}
