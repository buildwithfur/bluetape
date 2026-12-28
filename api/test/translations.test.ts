import { createHash, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  TranslationActivityResponse,
  TranslationFieldRef,
  TranslationReadResponse,
  TranslationRequestResponse,
} from '@bluetape/core/contracts/translations';
import { createTranslationRoutes } from '../src/routes/translations.js';
import { FALLBACK_MODEL, ProviderError } from '../src/lib/openrouter.js';
import { processPendingTranslations } from '../src/services/translations.js';
import {
  protectTranslatableText,
  restoreTranslatedText,
} from '../src/translation/protection.js';
import type {
  TranslateBatch,
  TranslationProviderInput,
} from '../src/translation/provider.js';
import { translateBatch } from '../src/translation/provider.js';
import { contentTranslations, tasks, userProfiles } from '../src/db/schema.js';
import { createTestDatabase, type TestDatabase } from './helpers/db.js';
import {
  addPlainMember,
  bodyOf,
  createTestApp,
  request,
  seedFamily,
  type FamilySetup,
} from './helpers/domain.js';

let testDb: TestDatabase;
let app: ReturnType<typeof createTestApp>;
let seed: FamilySetup;
let translateImpl: TranslateBatch;

const NOW = Date.now();

function echoTranslate(prefix = '[my]'): TranslateBatch {
  return async (inputs) =>
    inputs.map((input) => ({
      id: input.id,
      detectedSourceLocale: 'en',
      normalizedSource: input.text,
      translatedText: `${prefix} ${input.text}`,
      sourceIsTarget: false,
      provider: 'openrouter',
      model: 'test-model',
    }));
}

function sha256(source: string): string {
  return createHash('sha256').update(source, 'utf8').digest('hex');
}

async function setAutoTranslate(
  userId: string,
  enabled: boolean,
): Promise<void> {
  await testDb.db
    .update(userProfiles)
    .set({ autoTranslateEnabled: enabled })
    .where(eq(userProfiles.userId, userId));
}

async function seedTask(input: {
  title: string;
  titleLocale?: string | null;
  note?: string | null;
  noteLocale?: string | null;
  familyId?: string;
}): Promise<string> {
  const id = randomUUID();
  await testDb.db.insert(tasks).values({
    id,
    familyId: input.familyId ?? seed.familyId,
    title: input.title,
    titleLocale: input.titleLocale === undefined ? 'en' : input.titleLocale,
    note: input.note ?? null,
    noteLocale: input.noteLocale ?? null,
    status: 'pending',
    dueDate: '2026-11-06',
    createdBy: seed.memberId,
    completedAt: null,
    createdAt: NOW,
  });
  return id;
}

function taskRef(taskId: string, field: 'title' | 'note'): TranslationFieldRef {
  return { entityType: 'task', entityId: taskId, field };
}

function postRead(
  userId: string,
  fields: TranslationFieldRef[],
  targetLocale: string,
): Promise<Response> {
  return request(app, 'POST', '/translations/read', userId, {
    fields,
    targetLocale,
  });
}

function postRequest(
  userId: string,
  fields: TranslationFieldRef[],
  targetLocale: string,
): Promise<Response> {
  return request(app, 'POST', '/translations/request', userId, {
    fields,
    targetLocale,
  });
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  app = createTestApp((routes) => {
    routes.route(
      '/translations',
      createTranslationRoutes(testDb.db, {
        translate: (inputs) => translateImpl(inputs),
      }),
    );
  });
});

beforeEach(async () => {
  await testDb.reset();
  seed = await seedFamily(testDb.db);
  await addPlainMember(testDb.db, seed.familyId, 'l4b_other_member');
  translateImpl = echoTranslate();
});

afterAll(async () => {
  await testDb.close();
});

describe('translation protection', () => {
  it('protects and restores wiki targets, URLs, code, numbers, and structure', () => {
    const source =
      'Buy **2** kg at https://shop.sg/x and [[page:p1|Dinner]]\n- step `code`';
    const protectedText = protectTranslatableText(source);

    expect(protectedText.tokens.length).toBeGreaterThan(0);
    expect(protectedText.text).not.toContain('https://shop.sg/x');
    expect(protectedText.text).not.toContain('page:p1');
    expect(protectedText.text).not.toContain('2');

    const restored = restoreTranslatedText(protectedText.text, protectedText);
    expect(restored).toBe(source);
    expect(() =>
      restoreTranslatedText(
        protectedText.text.replace('__BT_A__', ''),
        protectedText,
      ),
    ).toThrow();
  });

  it('keeps every line, whatever the provider does with the breaks', () => {
    const source =
      '**Morning**\n• 60 degrees by 10:30\n1. 2 eggs\n\nHalf is 1/2\n  - deep';
    const guarded = protectTranslatableText(source);

    expect(guarded.text).not.toMatch(/[0-9]/);
    expect(restoreTranslatedText(guarded.text.replace(/\n/g, ''), guarded)).toBe(source);
    expect(restoreTranslatedText(guarded.text.replace(/\n/g, '\n\n'), guarded)).toBe(source);
  });

  it('refuses lines that come back in another order', () => {
    const guarded = protectTranslatableText('Wash\n• whites\n• colours');
    const [first, second, third] = guarded.text.split('\n');
    expect(() => restoreTranslatedText([first, third, second].join('\n'), guarded)).toThrow(
      'protected_token_moved',
    );
  });
});

describe('translation read-through cache', () => {
  it('stores a provider translation once and serves it from cache', async () => {
    await setAutoTranslate(seed.memberId, true);
    const taskId = await seedTask({ title: 'Restock pantry' });
    const ref = taskRef(taskId, 'title');

    const requested = await postRequest(seed.memberId, [ref], 'my');
    expect(requested.status).toBe(200);
    const requestBody = await bodyOf<TranslationRequestResponse>(requested);
    expect(requestBody).toEqual({ enabled: true, accepted: [ref] });

    const read = await postRead(seed.memberId, [ref], 'my');
    const readBody = await bodyOf<TranslationReadResponse>(read);
    expect(readBody.enabled).toBe(true);
    expect(readBody.results).toEqual([
      {
        ...ref,
        state: 'ready',
        translatedText: '[my] Restock pantry',
      },
    ]);

    // Idempotent: a fresh ready row is never reclaimed.
    const again = await bodyOf<TranslationRequestResponse>(
      await postRequest(seed.memberId, [ref], 'my'),
    );
    expect(again.accepted).toEqual([]);

    const rows = await testDb.db.select().from(contentTranslations);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('ready');
    expect(rows[0].generation).toBe(1);
    expect(rows[0].translatedText).toBe('[my] Restock pantry');
  });

  it('invalidates the cached result when the authored source changes', async () => {
    await setAutoTranslate(seed.memberId, true);
    const taskId = await seedTask({ title: 'Restock pantry' });
    const ref = taskRef(taskId, 'title');
    await postRequest(seed.memberId, [ref], 'my');

    await testDb.db
      .update(tasks)
      .set({ title: 'Restock fridge', titleLocale: 'en' })
      .where(eq(tasks.id, taskId));

    const stale = await bodyOf<TranslationReadResponse>(
      await postRead(seed.memberId, [ref], 'my'),
    );
    expect(stale.results[0]?.state).toBe('missing');

    const reclaimed = await bodyOf<TranslationRequestResponse>(
      await postRequest(seed.memberId, [ref], 'my'),
    );
    expect(reclaimed.accepted).toEqual([ref]);

    const fresh = await bodyOf<TranslationReadResponse>(
      await postRead(seed.memberId, [ref], 'my'),
    );
    expect(fresh.results[0]?.translatedText).toBe('[my] Restock fridge');

    const rows = await testDb.db.select().from(contentTranslations);
    expect(rows).toHaveLength(1);
    expect(rows[0].generation).toBe(2);
  });

  it('reports source_is_target without creating a job', async () => {    await setAutoTranslate(seed.memberId, true);
    const taskId = await seedTask({ title: 'Buy rice', titleLocale: 'en' });
    const ref = taskRef(taskId, 'title');

    let calls = 0;
    translateImpl = async (inputs) => {
      calls += 1;
      return echoTranslate()(inputs);
    };

    const readBody = await bodyOf<TranslationReadResponse>(
      await postRead(seed.memberId, [ref], 'en'),
    );
    expect(readBody.results[0]).toEqual({ ...ref, state: 'source_is_target' });

    const requestBody = await bodyOf<TranslationRequestResponse>(
      await postRequest(seed.memberId, [ref], 'en'),
    );
    expect(requestBody.accepted).toEqual([]);
    expect(calls).toBe(0);
    expect(await testDb.db.select().from(contentTranslations)).toHaveLength(0);
  });

  it('records provider failures with a retry cooldown', async () => {
    await setAutoTranslate(seed.memberId, true);
    const taskId = await seedTask({ title: 'Water plants' });
    const ref = taskRef(taskId, 'title');
    translateImpl = async () => {
      throw new ProviderError('provider_unavailable');
    };

    const requestBody = await bodyOf<TranslationRequestResponse>(
      await postRequest(seed.memberId, [ref], 'my'),
    );
    expect(requestBody.accepted).toEqual([ref]);

    const readBody = await bodyOf<TranslationReadResponse>(
      await postRead(seed.memberId, [ref], 'my'),
    );
    expect(readBody.results[0]?.state).toBe('failed');
    expect(readBody.results[0]?.retryAfter).toBeGreaterThan(Date.now());

    const rows = await testDb.db.select().from(contentTranslations);
    expect(rows[0].status).toBe('failed');
    expect(rows[0].errorCode).toBe('provider_unavailable');

    // A failed row inside its cooldown is not reclaimed.
    const again = await bodyOf<TranslationRequestResponse>(
      await postRequest(seed.memberId, [ref], 'my'),
    );
    expect(again.accepted).toEqual([]);
  });

  it('restores protected Markdown around the translated text', async () => {
    await setAutoTranslate(seed.memberId, true);
    const source =
      'Buy **2** kg at https://shop.sg/x and [[page:p1|Dinner]]\n- step';
    const taskId = await seedTask({ title: 'Market run', note: source });
    const ref = taskRef(taskId, 'note');
    let captured: TranslationProviderInput[] = [];
    translateImpl = async (inputs) => {
      captured = inputs;
      return echoTranslate()(inputs);
    };

    await postRequest(seed.memberId, [ref], 'my');
    expect(captured).toHaveLength(1);
    expect(captured[0].text).not.toContain('https://shop.sg/x');
    expect(captured[0].text).not.toContain('page:p1');

    const readBody = await bodyOf<TranslationReadResponse>(
      await postRead(seed.memberId, [ref], 'my'),
    );
    const translated = readBody.results[0]?.translatedText ?? '';
    expect(translated).toContain('**2**');
    expect(translated).toContain('https://shop.sg/x');
    expect(translated).toContain('[[page:p1|Dinner]]');
    expect(translated).toContain('- step');
    expect(translated).toContain('[my]');
  });

  it('dedupes duplicate concurrent requests to one provider call', async () => {
    await setAutoTranslate(seed.memberId, true);
    const taskId = await seedTask({ title: 'Take out trash' });
    const ref = taskRef(taskId, 'title');
    let calls = 0;
    translateImpl = async (inputs) => {
      calls += 1;
      await new Promise((resolve) => setTimeout(resolve, 25));
      return echoTranslate()(inputs);
    };

    const [first, second] = await Promise.all([
      postRequest(seed.memberId, [ref], 'my'),
      postRequest(seed.memberId, [ref], 'my'),
    ]);
    const firstBody = await bodyOf<TranslationRequestResponse>(first);
    const secondBody = await bodyOf<TranslationRequestResponse>(second);

    expect(firstBody.accepted.length + secondBody.accepted.length).toBe(1);
    expect(calls).toBe(1);
    const rows = await testDb.db.select().from(contentTranslations);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('ready');
    expect(rows[0].generation).toBe(1);
  });
});

describe('long notes', () => {
  it('go to AI on their own, so a failed one does not spoil the rest', async () => {
    await setAutoTranslate(seed.memberId, true);
    const note = `Every morning\n• ${'Wipe the table. '.repeat(120)}`;
    const long = await seedTask({ title: 'Kitchen', note, noteLocale: 'en' });
    const short = await seedTask({ title: 'Mop', note: 'Use cold water' });
    const calls: TranslationProviderInput[][] = [];
    translateImpl = async (inputs) => {
      calls.push(inputs);
      if (inputs.some(({ text }) => text.length > 1500)) throw new ProviderError('provider_timeout');
      return echoTranslate()(inputs);
    };
    const fields = [taskRef(long, 'title'), taskRef(long, 'note'), taskRef(short, 'note')];
    await postRequest(seed.memberId, fields, 'my');

    expect(calls.map((inputs) => inputs.map(({ mode }) => mode))).toEqual([
      ['label'],
      ['document'],
      ['instruction'],
    ]);
    const read = await bodyOf<TranslationReadResponse>(await postRead(seed.memberId, fields, 'my'));
    expect(read.results.map(({ state }) => state)).toEqual(['ready', 'failed', 'ready']);
  });
});

describe('translation authorization and gate', () => {
  it('hides another family’s entities behind 404', async () => {
    await setAutoTranslate(seed.outsiderId, true);
    const taskId = await seedTask({ title: 'Private household task' });
    const ref = taskRef(taskId, 'title');

    const read = await postRead(seed.outsiderId, [ref], 'my');
    expect(read.status).toBe(404);
    const requestResponse = await postRequest(seed.outsiderId, [ref], 'my');
    expect(requestResponse.status).toBe(404);
    expect(await testDb.db.select().from(contentTranslations)).toHaveLength(0);
  });

  it('translates a language the person asked for, with the gate off', async () => {
    const ref = taskRef(await seedTask({ title: 'Fold laundry' }), 'title');
    translateImpl = echoTranslate();

    const response = await request(app, 'POST', '/translations/request', seed.memberId, {
      fields: [ref],
      targetLocale: 'my',
      asked: true,
    });
    expect(await bodyOf<TranslationRequestResponse>(response)).toEqual({
      enabled: true,
      accepted: [ref],
    });
  });

  it('never creates jobs when the auto-translate gate is off', async () => {
    const taskId = await seedTask({ title: 'Fold laundry' });
    const ref = taskRef(taskId, 'title');
    let calls = 0;
    translateImpl = async (inputs) => {
      calls += 1;
      return echoTranslate()(inputs);
    };

    const requestBody = await bodyOf<TranslationRequestResponse>(
      await postRequest(seed.memberId, [ref], 'my'),
    );
    expect(requestBody).toEqual({ enabled: false, accepted: [] });
    expect(calls).toBe(0);
    expect(await testDb.db.select().from(contentTranslations)).toHaveLength(0);

    const readBody = await bodyOf<TranslationReadResponse>(
      await postRead(seed.memberId, [ref], 'my'),
    );
    expect(readBody.enabled).toBe(false);
    expect(readBody.results[0]?.state).toBe('missing');
  });

  it('still serves an existing cached translation when the gate is off', async () => {
    await setAutoTranslate(seed.memberId, true);
    const taskId = await seedTask({ title: 'Sweep floor' });
    const ref = taskRef(taskId, 'title');
    await postRequest(seed.memberId, [ref], 'my');

    await setAutoTranslate(seed.memberId, false);
    const readBody = await bodyOf<TranslationReadResponse>(
      await postRead(seed.memberId, [ref], 'my'),
    );
    expect(readBody.enabled).toBe(false);
    expect(readBody.results[0]).toEqual({
      ...ref,
      state: 'ready',
      translatedText: '[my] Sweep floor',
    });
  });
});

describe('translation activity', () => {
  it('aggregates pending/ready/failed counts for the active family and locale', async () => {
    await setAutoTranslate(seed.memberId, true);
    const readyId = await seedTask({ title: 'Ready task' });
    const failedId = await seedTask({ title: 'Failed task' });
    translateImpl = echoTranslate();
    await postRequest(seed.memberId, [taskRef(readyId, 'title')], 'my');
    translateImpl = async () => {
      throw new ProviderError('provider_timeout');
    };
    await postRequest(seed.memberId, [taskRef(failedId, 'title')], 'my');

    await testDb.db.insert(contentTranslations).values([
      {
        id: randomUUID(),
        familyId: seed.familyId,
        entityType: 'task',
        entityId: randomUUID(),
        field: 'title',
        targetLocale: 'my',
        sourceHash: 'pending-hash',
        generation: 1,
        status: 'pending',
        leaseExpiresAt: Date.now() + 60_000,
        updatedAt: Date.now(),
      },
      {
        id: randomUUID(),
        familyId: seed.familyId,
        entityType: 'task',
        entityId: randomUUID(),
        field: 'title',
        targetLocale: 'my',
        sourceHash: 'same-hash',
        generation: 1,
        status: 'source_is_target',
        updatedAt: Date.now(),
      },
    ]);

    const activity = await request(
      app,
      'GET',
      '/translations/activity?targetLocale=my',
      seed.memberId,
    );
    expect(activity.status).toBe(200);
    const body = await bodyOf<TranslationActivityResponse>(activity);
    expect(body).toEqual({
      enabled: true,
      pending: true,
      counts: { pending: 1, ready: 1, failed: 1, sourceIsTarget: 1 },
    });
  });

  it('returns a disabled, zeroed activity when the gate is off', async () => {
    const activity = await bodyOf<TranslationActivityResponse>(
      await request(app, 'GET', '/translations/activity', seed.memberId),
    );
    expect(activity).toEqual({
      enabled: false,
      pending: false,
      counts: { pending: 0, ready: 0, failed: 0, sourceIsTarget: 0 },
    });
  });
});

describe('processPendingTranslations', () => {
  it('drains pending rows with an expired lease for the future cron lane', async () => {
    await setAutoTranslate(seed.memberId, true);
    const taskId = await seedTask({ title: 'Scheduled drain' });
    const source = 'Scheduled drain';
    await testDb.db.insert(contentTranslations).values({
      id: randomUUID(),
      familyId: seed.familyId,
      entityType: 'task',
      entityId: taskId,
      field: 'title',
      targetLocale: 'my',
      sourceHash: sha256(source),
      generation: 1,
      status: 'pending',
      leaseExpiresAt: Date.now() - 1_000,
      updatedAt: Date.now() - 2_000,
    });

    const result = await processPendingTranslations(
      testDb.db,
      { limit: 5 },
      { translate: echoTranslate() },
    );
    expect(result).toEqual({
      claimed: 1,
      ready: 1,
      failed: 0,
      sourceIsTarget: 0,
      skipped: 0,
    });

    const rows = await testDb.db.select().from(contentTranslations);
    expect(rows[0].status).toBe('ready');
    expect(rows[0].leaseExpiresAt).toBeNull();
  });
});

describe('translating when the main model is down', () => {
  it('asks the fallback model without letting it think, and names it in the result', async () => {
    const sent: Array<{ model: string; reasoning: unknown; provider: { only: string[] } }> = [];
    const fetchImpl: typeof fetch = async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      sent.push(body);
      if (body.model !== FALLBACK_MODEL) return new Response('', { status: 503 });
      const content = JSON.stringify({
        results: [
          {
            id: 'a',
            detectedSourceLocale: 'en',
            normalizedSource: 'Wipe the table',
            translatedText: 'Lap meja',
            sourceIsTarget: false,
          },
        ],
      });
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content } }] });
    };
    const [result] = await translateBatch(
      [{ id: 'a', text: 'Wipe the table', targetLocale: 'id', mode: 'label' }],
      { apiKey: 'k', fetchImpl },
    );
    expect(result).toMatchObject({ translatedText: 'Lap meja', model: FALLBACK_MODEL });
    expect(sent).toHaveLength(2);
    expect(sent[1]).toMatchObject({
      reasoning: { effort: 'none' },
      provider: { only: ['deepinfra/fp8'], allow_fallbacks: false, data_collection: 'deny' },
    });
  });
});
