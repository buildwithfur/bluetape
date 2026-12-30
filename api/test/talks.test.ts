import type { AddressInfo } from 'node:net';
import { serve, type ServerType } from '@hono/node-server';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import WebSocket, { WebSocketServer } from 'ws';
import { AI_CONSENT } from '@bluetape/core/contracts';
import type { TalkServerMessage } from '@bluetape/core/contracts/talk';
import { createApp } from '../src/app.js';
import { talkUsage, userProfiles } from '../src/db/schema.js';
import { createTalks } from '../src/services/talks.js';
import { singaporeToday } from '../src/lib/date.js';
import { openScribe } from '../src/talk/listener.js';
import { MAX_MESSAGE_BYTES } from '../src/talk/sockets.js';
import { createTestAuthProvider, TEST_USER_HEADER } from './helpers/auth.js';
import { createTestDatabase, type TestDatabase } from './helpers/db.js';
import { seedFamily, type FamilySetup } from './helpers/domain.js';

/** The real app and sockets, with a stand-in for the speech service. */
let testDb: TestDatabase;
let seed: FamilySetup;
let server: ServerType;
let sockets: WebSocketServer;
let scribe: WebSocketServer;
let scribeAsked: string[];
let scribeRefuses: boolean;
let base: string;
const open: WebSocket[] = [];

const portOf = (listening: { address: () => unknown }) => (listening.address() as AddressInfo).port;

beforeAll(async () => {
  testDb = await createTestDatabase();
  scribe = new WebSocketServer({ port: 0, verifyClient: () => !scribeRefuses });
  scribe.on('connection', (socket, request) => {
    scribeAsked.push(request.url ?? '');
    let bytes = 0;
    socket.send(JSON.stringify({ message_type: 'session_started' }));
    socket.on('message', (data) => {
      const chunk = JSON.parse(String(data)) as { audio_base_64: string; commit: boolean };
      bytes += Buffer.from(chunk.audio_base_64, 'base64').length;
      const text = `heard ${bytes}`;
      socket.send(
        JSON.stringify({ message_type: chunk.commit ? 'committed_transcript' : 'partial_transcript', text }),
      );
    });
  });
  const speech = `ws://localhost:${portOf(scribe)}/speech`;
  sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
  const app = createApp({
    checkDb: async () => undefined,
    db: testDb.db,
    authProvider: createTestAuthProvider(),
    talks: createTalks(testDb.db, {
      openListener: (rate, events) => openScribe(rate, events, speech),
      translate: async ({ text, locale }) => `${locale}:${text}`,
    }),
  });
  await new Promise<void>((resolve) => {
    server = serve({ fetch: app.fetch, port: 0, websocket: { server: sockets } }, () => resolve());
  });
  base = `localhost:${portOf(server)}/api/v1`;
});

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.stubEnv('FEATURE_LIVE_TALK', 'everyone');
  scribeAsked = [];
  scribeRefuses = false;
  await testDb.reset();
  seed = await seedFamily(testDb.db);
  await setProfile(seed.memberId, { locale: 'my-MM' });
  vi.stubEnv('FEATURE_ONLINE_LISTENING', seed.familyId);
});

afterEach(() => {
  for (const socket of open.splice(0)) socket.terminate();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

afterAll(async () => {
  scribe.close();
  server.close();
  await testDb.close();
});

const setProfile = (userId: string, values: Partial<typeof userProfiles.$inferInsert>) =>
  testDb.db.update(userProfiles).set(values).where(eq(userProfiles.userId, userId));

const start = (userId: string, readerId: string) =>
  fetch(`http://${base}/talks`, {
    method: 'POST',
    headers: { [TEST_USER_HEADER]: userId, 'Content-Type': 'application/json' },
    body: JSON.stringify({ readerId }),
  });

const end = (id: string, userId: string) =>
  fetch(`http://${base}/talks/${id}`, { method: 'DELETE', headers: { [TEST_USER_HEADER]: userId } });

async function startedId(): Promise<string> {
  const response = await start(seed.ownerId, seed.memberId);
  expect(response.status).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

function join(id: string, userId?: string) {
  const got: TalkServerMessage[] = [];
  const socket = new WebSocket(`ws://${base}/talks/${id}/live`, {
    headers: userId ? { [TEST_USER_HEADER]: userId } : {},
  });
  open.push(socket);
  const status = new Promise<number>((resolve, reject) => {
    socket.on('open', () => resolve(101));
    socket.on('unexpected-response', (_, response) => resolve(response.statusCode ?? 0));
    socket.on('error', reject);
  });
  socket.on('message', (data) => got.push(JSON.parse(String(data)) as TalkServerMessage));
  return { got, socket, status };
}

const invitation = async (userId: string) => {
  const response = await fetch(`http://${base}/sync`, { headers: { [TEST_USER_HEADER]: userId } });
  return ((await response.json()) as { talk: unknown }).talk;
};

describe('/talks', () => {
  it('carries speech from one phone to the other', async () => {
    const id = await startedId();
    expect(await invitation(seed.memberId)).toMatchObject({ id, speaker: { userId: seed.ownerId } });
    expect(await invitation(seed.adminId)).toBeNull();

    const speaker = join(id, seed.ownerId);
    const reader = join(id, seed.memberId);
    expect(await Promise.all([speaker.status, reader.status])).toEqual([101, 101]);

    speaker.socket.send(JSON.stringify({ type: 'start', sampleRate: 16_000 }));
    // Sent before the speech service has answered: nothing may be lost.
    speaker.socket.send(new Uint8Array(3200));
    speaker.socket.send(new Uint8Array(3200));
    await vi.waitFor(() =>
      expect(reader.got).toContainEqual(
        expect.objectContaining({ line: expect.objectContaining({ text: 'heard 6400' }) }),
      ),
    );
    expect((await end(id, seed.memberId)).status).toBe(403);
    expect((await end(id, seed.ownerId)).status).toBe(204);
    await vi.waitFor(() => expect(reader.got.at(-1)).toEqual({ type: 'ended' }), 5_000);
    expect(reader.got.filter(({ type }) => type === 'line').at(-1)).toMatchObject({
      line: { translation: 'my:heard 22400', final: true },
    });
    expect(scribeAsked[0]).toContain('audio_format=pcm_16000');
    expect(await invitation(seed.memberId)).toBeNull();
  });

  it('says so when the speech service refuses', async () => {
    scribeRefuses = true;
    const speaker = join(await startedId(), seed.ownerId);
    await speaker.status;
    speaker.socket.send(JSON.stringify({ type: 'start', sampleRate: 16_000 }));
    await vi.waitFor(() =>
      expect(speaker.got.at(-1)).toMatchObject({ state: { listening: false, pause: 'failed' } }),
    );
  });

  it('lets only its two people in', async () => {
    const id = await startedId();
    expect(await join(id, seed.adminId).status).toBe(404);
    expect(await join(id, seed.outsiderId).status).toBe(404);
    expect(await join(id).status).toBe(401);
    expect(await join('unknown', seed.ownerId).status).toBe(404);
  });

  it('never listens to the reader', async () => {
    const reader = join(await startedId(), seed.memberId);
    await reader.status;
    reader.socket.send(JSON.stringify({ type: 'start', sampleRate: 16_000 }));
    reader.socket.send(new Uint8Array(3200));
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(scribeAsked).toEqual([]);
  });

  it('needs a yes that named what is sent', async () => {
    const statusWith = async (aiConsentVersion: number) => {
      await setProfile(seed.ownerId, { aiConsentVersion });
      return (await start(seed.ownerId, seed.memberId)).status;
    };
    expect(await statusWith(AI_CONSENT.talk)).toBe(403);
    expect(await statusWith(AI_CONSENT.voice)).toBe(201);
    vi.stubEnv('FEATURE_ONLINE_LISTENING', '');
    expect(await statusWith(AI_CONSENT.text)).toBe(403);
    expect(await statusWith(AI_CONSENT.talk)).toBe(201);
  });

  it('listens on the phone unless the family is switched to online', async () => {
    vi.stubEnv('FEATURE_ONLINE_LISTENING', 'another-family');
    const speaker = join(await startedId(), seed.ownerId);
    await speaker.status;
    await vi.waitFor(() => expect(speaker.got[0]).toMatchObject({ talk: { listensOn: 'phone' } }));
    speaker.socket.send(JSON.stringify({ type: 'start', sampleRate: 16_000 }));
    speaker.socket.send(new Uint8Array(3200));
    speaker.socket.send(JSON.stringify({ type: 'words', text: 'Hello.', final: true }));
    await vi.waitFor(() =>
      expect(speaker.got.at(-1)).toMatchObject({ line: { translation: 'my:Hello.', final: true } }),
    );
    expect(scribeAsked).toEqual([]);
  });

  it('gives each family its time a month', async () => {
    const { familyId } = seed;
    const month = singaporeToday().slice(0, 7);
    await testDb.db.insert(talkUsage).values([
      { familyId, month: '2020-01', seconds: 90_000 },
      { familyId, month, seconds: 299 * 60 },
    ]);
    const speaker = join(await startedId(), seed.ownerId);
    await speaker.status;
    speaker.socket.send(JSON.stringify({ type: 'start', sampleRate: 16_000 }));
    await new Promise((resolve) => setTimeout(resolve, 1_200));
    speaker.socket.send(JSON.stringify({ type: 'stop' }));
    const used = async () =>
      (await testDb.db.select().from(talkUsage).where(eq(talkUsage.month, month)))[0]!.seconds;
    await vi.waitFor(async () => expect(await used()).toBe(299 * 60 + 1));

    vi.stubEnv('LIVE_TALK_MONTHLY_MINUTES', '299');
    const refused = await start(seed.ownerId, seed.memberId);
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({
      error: { code: 'allowance_used', details: { minutes: 299 } },
    });
  });

  it('needs the feature switched on for the speaker', async () => {
    vi.stubEnv('FEATURE_LIVE_TALK', seed.adminId);
    expect((await start(seed.ownerId, seed.memberId)).status).toBe(403);
    expect((await start(seed.adminId, seed.memberId)).status).toBe(201);
  });

  it('needs a reader in the family who reads another language', async () => {
    expect((await start(seed.ownerId, seed.outsiderId)).status).toBe(400);
    expect((await start(seed.ownerId, seed.ownerId)).status).toBe(400);
    expect((await start(seed.ownerId, seed.adminId)).status).toBe(409);
  });
});
