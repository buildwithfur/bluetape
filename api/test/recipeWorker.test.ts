import { createHash, randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { and, eq } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { AppEnv } from '../src/auth/middleware.js';
import {
  contentTranslations,
  families,
  familyMembers,
  files,
  pendingFiles,
  recipeImportJobs,
  recipeIngredients,
  recipes,
  recipeSteps,
  tasks,
  userProfiles,
  users,
} from '../src/db/schema.js';
import { createFileRoutes } from '../src/routes/files.js';
import {
  createRecipeWorkerRoutes,
  RECIPE_WORKER_ROUTE_PREFIX,
} from '../src/routes/recipeWorker.js';
import { processPendingTranslations } from '../src/cron.js';
import {
  MAX_RECIPE_JOB_ATTEMPTS,
  sweepRecipeJobs,
} from '../src/services/recipeJobs.js';
import { AppError } from '../src/lib/errors.js';
import type { R2Storage, StoredObject } from '../src/storage/r2.js';
import type { TranslateBatch } from '../src/translation/provider.js';
import { createTestDatabase, type TestDatabase } from './helpers/db.js';

const NOW = Date.now();
const SECRET = 'worker-secret';
const FAMILY_ID = 'fam_a';
const USER_ID = 'user_a';
const RECIPE_ID = 'recipe_a';
const JOB_ID = 'job_a';

function fakeStorage() {
  const objects = new Map<string, StoredObject>();
  const storage: R2Storage = {
    async putObject(key, body, contentType) {
      objects.set(key, { body, contentType, contentLength: body.byteLength });
    },
    async getObject(key) {
      return objects.get(key) ?? null;
    },
    async deleteObject(key) {
      objects.delete(key);
    },
  };
  return { storage, objects };
}

let testDb: TestDatabase;
let fake: ReturnType<typeof fakeStorage>;
let app: Hono<AppEnv>;

function buildApp(): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.use('*', async (c, next) => {
    const userId = c.req.header('x-test-user-id')?.trim();
    if (userId) c.set('userId', userId);
    await next();
  });

  routes.route(
    RECIPE_WORKER_ROUTE_PREFIX,
    createRecipeWorkerRoutes(testDb.db, {
      storage: fake.storage,
      secret: SECRET,
    }),
  );
  routes.route('/api/v1/files', createFileRoutes(testDb.db, { storage: fake.storage }));

  routes.onError((error, c) => {
    if (error instanceof AppError) {
      return c.json(
        { error: { code: error.code, message: error.message } },
        error.status,
      );
    }
    console.error(error);
    return c.json(
      { error: { code: 'internal_error', message: error.message } },
      500,
    );
  });

  return routes;
}

beforeAll(async () => {
  testDb = await createTestDatabase();
});

beforeEach(async () => {
  await testDb.reset();
  fake = fakeStorage();
  app = buildApp();
  await seedFamily();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await testDb?.close();
});

// ─── Seeds ──────────────────────────────────────────────────────────

async function seedFamily(): Promise<void> {
  await testDb.db.insert(users).values({ id: USER_ID, createdAt: NOW });
  await testDb.db.insert(families).values({
    id: FAMILY_ID,
    name: 'Household A',
    ownerUserId: USER_ID,
    inviteToken: 'invite_a',
    createdAt: NOW,
  });
  await testDb.db.insert(familyMembers).values({
    id: 'member_a',
    familyId: FAMILY_ID,
    userId: USER_ID,
    role: 'admin',
    displayName: 'A',
    joinedAt: NOW,
  });
  await testDb.db.insert(userProfiles).values({
    id: 'profile_a',
    userId: USER_ID,
    displayName: 'A',
    locale: 'en',
    timezone: 'Asia/Singapore',
    currentFamilyId: FAMILY_ID,
    autoTranslateEnabled: true,
  });
}

interface SeedJobOptions {
  status?: 'queued' | 'processing' | 'needs_review' | 'failed' | 'published';
  stage?:
    | 'queued'
    | 'reading_source'
    | 'reading_caption'
    | 'transcribing'
    | 'extracting_recipe'
    | 'needs_review'
    | 'failed'
    | 'published';
  attemptCount?: number;
  leaseToken?: string | null;
  leaseExpiresAt?: number | null;
  createdAt?: number;
  id?: string;
  targetLocale?: string;
}

/** Draft recipe + import job owned by the seeded family. */
async function seedJob(options: SeedJobOptions = {}): Promise<{
  recipeId: string;
  jobId: string;
}> {
  const recipeId = options.id ? `${options.id}_recipe` : RECIPE_ID;
  const jobId = options.id ?? JOB_ID;
  const createdAt = options.createdAt ?? NOW;

  await testDb.db.insert(recipes).values({
    id: recipeId,
    familyId: FAMILY_ID,
    title: '',
    status: 'draft',
    sourceUrl: 'https://example.com/soup',
    normalizedSourceUrl: 'https://example.com/soup',
    sourceType: 'website',
    sourceDomain: 'example.com',
    searchText: '',
    ingredientCount: 0,
    stepCount: 0,
    createdBy: USER_ID,
    updatedBy: USER_ID,
    createdAt,
    updatedAt: createdAt,
  });

  await testDb.db.insert(recipeImportJobs).values({
    id: jobId,
    familyId: FAMILY_ID,
    recipeId,
    sourceUrl: 'https://example.com/soup',
    normalizedSourceUrl: 'https://example.com/soup',
    sourceType: 'website',
    sourceDomain: 'example.com',
    targetLocale: options.targetLocale ?? 'en',
    pipelineVersion: 4,
    createdBy: USER_ID,
    status: options.status ?? 'queued',
    stage: options.stage ?? 'queued',
    attemptCount: options.attemptCount ?? 0,
    leaseToken: options.leaseToken ?? null,
    leaseExpiresAt: options.leaseExpiresAt ?? null,
    createdAt,
    updatedAt: createdAt,
  });

  return { recipeId, jobId };
}

async function jobRow(jobId = JOB_ID) {
  const [row] = await testDb.db
    .select()
    .from(recipeImportJobs)
    .where(eq(recipeImportJobs.id, jobId));
  return row;
}

async function recipeRow(recipeId = RECIPE_ID) {
  const [row] = await testDb.db
    .select()
    .from(recipes)
    .where(eq(recipes.id, recipeId));
  return row;
}

// ─── HTTP helpers ───────────────────────────────────────────────────

function authed(extra: Record<string, string> = {}): Headers {
  const headers = new Headers(extra);
  headers.set('authorization', `Bearer ${SECRET}`);
  return headers;
}

function postJson(
  path: string,
  body: unknown,
  headers: Headers = authed({ 'content-type': 'application/json' }),
): Promise<Response> {
  return Promise.resolve(
    app.request(`${RECIPE_WORKER_ROUTE_PREFIX}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    }),
  );
}

async function claim(
  jobId = JOB_ID,
  workerId = 'worker-1',
): Promise<{ leaseToken: string; [key: string]: unknown }> {
  const res = await postJson('/claim', { jobId, workerId });
  expect(res.status).toBe(200);
  return (await res.json()) as { leaseToken: string };
}

async function uploadImage(
  bytes = new Uint8Array([1, 2, 3, 4]),
  contentType = 'image/png',
): Promise<string> {
  const res = await app.request(`${RECIPE_WORKER_ROUTE_PREFIX}/upload-image`, {
    method: 'POST',
    headers: authed({ 'content-type': contentType }),
    body: bytes,
  });
  expect(res.status).toBe(200);
  const body = (await res.json()) as { storageId: string };
  return body.storageId;
}

// ─── Tests ──────────────────────────────────────────────────────────

describe('recipe worker authentication', () => {
  const PATHS = ['/upload-image', '/claim', '/stage', '/complete', '/fail'];

  it.each(PATHS)('rejects %s without a bearer token', async (path) => {
    const res = await app.request(`${RECIPE_WORKER_ROUTE_PREFIX}${path}`, {
      method: 'POST',
    });
    expect(res.status).toBe(401);
  });

  it.each(PATHS)('rejects %s with the wrong secret', async (path) => {
    const res = await app.request(`${RECIPE_WORKER_ROUTE_PREFIX}${path}`, {
      method: 'POST',
      headers: { authorization: 'Bearer not-the-secret' },
    });
    expect(res.status).toBe(401);
  });

  it('fails closed when no secret is configured', async () => {
    const routes = new Hono<AppEnv>();
    routes.route(
      RECIPE_WORKER_ROUTE_PREFIX,
      createRecipeWorkerRoutes(testDb.db, {
        storage: fake.storage,
        secret: null,
      }),
    );
    routes.onError((error, c) => {
      if (error instanceof AppError) {
        return c.json({ error: { code: error.code, message: error.message } }, error.status);
      }
      return c.json({ error: { code: 'internal_error', message: 'x' } }, 500);
    });

    const res = await routes.request(`${RECIPE_WORKER_ROUTE_PREFIX}/claim`, {
      method: 'POST',
      headers: authed(),
    });
    expect(res.status).toBe(401);
  });
});

describe('POST /recipe-worker/upload-image', () => {
  it('stores the object in R2 and a pending_files row, with no files row', async () => {
    const bytes = new Uint8Array([10, 20, 30]);
    const storageId = await uploadImage(bytes, 'image/jpeg');

    expect(fake.objects.get(storageId)?.contentType).toBe('image/jpeg');
    expect(fake.objects.get(storageId)?.body).toEqual(bytes);

    const [pending] = await testDb.db
      .select()
      .from(pendingFiles)
      .where(eq(pendingFiles.id, storageId));
    expect(pending).toMatchObject({
      id: storageId,
      contentType: 'image/jpeg',
      size: 3,
    });

    const fileRows = await testDb.db.select().from(files);
    expect(fileRows).toHaveLength(0);
  });

  it('rejects an unsupported content type', async () => {
    const res = await app.request(`${RECIPE_WORKER_ROUTE_PREFIX}/upload-image`, {
      method: 'POST',
      headers: authed({ 'content-type': 'text/html' }),
      body: new Uint8Array([1]),
    });
    expect(res.status).toBe(415);
  });

  it('rejects an empty body', async () => {
    const res = await app.request(`${RECIPE_WORKER_ROUTE_PREFIX}/upload-image`, {
      method: 'POST',
      headers: authed({ 'content-type': 'image/png' }),
      body: new Uint8Array([]),
    });
    expect(res.status).toBe(400);
  });
});

describe('POST /recipe-worker/claim', () => {
  it('claims a queued job and returns the worker payload', async () => {
    await seedJob();

    const res = await postJson('/claim', { jobId: JOB_ID, workerId: 'worker-7' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      jobId: JOB_ID,
      recipeId: RECIPE_ID,
      sourceUrl: 'https://example.com/soup',
      sourceType: 'website',
      targetLocale: 'en',
    });
    expect(String(body.leaseToken)).toMatch(/^worker-7:/);

    const row = await jobRow();
    expect(row.status).toBe('processing');
    expect(row.stage).toBe('reading_source');
    expect(row.attemptCount).toBe(1);
    expect(row.leaseToken).toBe(body.leaseToken);
    expect(row.leaseExpiresAt).toBeGreaterThan(NOW);
  });

  it('rejects a second claim while the lease is live', async () => {
    await seedJob();
    await claim();
    const res = await postJson('/claim', { jobId: JOB_ID, workerId: 'worker-2' });
    expect(res.status).toBe(200);
    expect(await res.json()).toBeNull();
    expect((await jobRow()).attemptCount).toBe(1);
  });

  it('reclaims a job whose lease expired', async () => {
    await seedJob({
      status: 'processing',
      stage: 'transcribing',
      attemptCount: 1,
      leaseToken: 'old-worker:dead',
      leaseExpiresAt: Date.now() - 60_000,
    });

    const body = await claim(JOB_ID, 'worker-9');
    expect(body.leaseToken).not.toBe('old-worker:dead');
    const row = await jobRow();
    expect(row.attemptCount).toBe(2);
    expect(row.leaseToken).toBe(body.leaseToken);
  });

  it('does not claim needs_review, failed, or published jobs', async () => {
    for (const status of ['needs_review', 'failed', 'published'] as const) {
      await testDb.reset();
      await seedFamily();
      await seedJob({ status, stage: status });
      const res = await postJson('/claim', { jobId: JOB_ID });
      expect(await res.json()).toBeNull();
    }
  });

  it('returns null for an unknown job', async () => {
    const res = await postJson('/claim', { jobId: 'missing' });
    expect(res.status).toBe(200);
    expect(await res.json()).toBeNull();
  });
});

describe('POST /recipe-worker/stage', () => {
  it('updates the stage and renews the lease for the holder', async () => {
    await seedJob();
    const { leaseToken } = await claim();
    const before = await jobRow();

    const res = await postJson('/stage', {
      jobId: JOB_ID,
      leaseToken,
      stage: 'transcribing',
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });

    const row = await jobRow();
    expect(row.stage).toBe('transcribing');
    expect(row.leaseExpiresAt).toBeGreaterThanOrEqual(before.leaseExpiresAt!);
  });

  it('rejects a stale lease with 409 and leaves the stage alone', async () => {
    await seedJob({
      status: 'processing',
      stage: 'reading_source',
      leaseToken: 'other:token',
      leaseExpiresAt: Date.now() + 60_000,
    });

    const res = await postJson('/stage', {
      jobId: JOB_ID,
      leaseToken: 'not-the-lease',
      stage: 'extracting_recipe',
    });
    expect(res.status).toBe(409);
    expect((await jobRow()).stage).toBe('reading_source');
  });

  it('rejects an expired lease even when the token matches', async () => {
    await seedJob({
      status: 'processing',
      leaseToken: 'worker:expired',
      leaseExpiresAt: Date.now() - 1,
    });
    const res = await postJson('/stage', {
      jobId: JOB_ID,
      leaseToken: 'worker:expired',
      stage: 'transcribing',
    });
    expect(res.status).toBe(409);
  });
});

describe('POST /recipe-worker/complete', () => {
  async function completeBody(leaseToken: string, imageId?: string) {
    return {
      jobId: JOB_ID,
      leaseToken,
      title: '  Chicken Rice  ',
      ingredients: ['2 cups rice', '1 chicken'],
      steps: ['Flat step that is replaced by sections'],
      sections: [
        { name: 'Sauce', ingredients: [], steps: ['Mix chili', 'Serve'] },
      ],
      sourceName: 'Uncle Roger',
      sourceImageStorageId: imageId,
      sourceLanguage: 'zh',
    };
  }

  it('promotes the pending image, replaces children, and marks the job needs_review', async () => {
    const { recipeId } = await seedJob();

    // Pre-existing (stale) children must be replaced.
    await testDb.db.insert(recipeIngredients).values({
      id: 'old_ingredient',
      familyId: FAMILY_ID,
      recipeId,
      section: 'Old',
      text: 'stale ingredient',
      sourceLocale: 'en',
      sortOrder: 0,
    });
    await testDb.db.insert(recipeSteps).values({
      id: 'old_step',
      familyId: FAMILY_ID,
      recipeId,
      section: 'Old',
      text: 'stale step',
      sourceLocale: 'en',
      sortOrder: 0,
    });
    await testDb.db.insert(contentTranslations).values({
      id: 'old_translation',
      familyId: FAMILY_ID,
      entityType: 'recipeIngredient',
      entityId: 'old_ingredient',
      field: 'text',
      targetLocale: 'id',
      sourceHash: 'hash',
      generation: 1,
      status: 'ready',
      translatedText: 'lama',
      updatedAt: NOW,
    });

    const imageId = await uploadImage();
    const { leaseToken } = await claim();

    const res = await postJson('/complete', await completeBody(leaseToken, imageId));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });

    const job = await jobRow();
    expect(job.status).toBe('needs_review');
    expect(job.stage).toBe('needs_review');
    expect(job.leaseToken).toBeNull();
    expect(job.leaseExpiresAt).toBeNull();
    expect(job.lastErrorCode).toBeNull();

    const recipe = await recipeRow();
    expect(recipe.title).toBe('Chicken Rice');
    expect(recipe.titleLocale).toBe('zh');
    expect(recipe.sourceLanguage).toBe('zh');
    expect(recipe.sourceName).toBe('Uncle Roger');
    expect(recipe.sourceImageStorageId).toBe(imageId);
    expect(recipe.sourceImageUrl).toBeNull();
    expect(recipe.ingredientCount).toBe(2);
    expect(recipe.stepCount).toBe(2);
    // The user publishes after review; the worker never does.
    expect(recipe.status).toBe('draft');
    expect(recipe.searchText).toContain('chicken rice');

    const ingredients = await testDb.db
      .select()
      .from(recipeIngredients)
      .where(eq(recipeIngredients.recipeId, recipeId));
    expect(ingredients.map((row) => row.text).sort()).toEqual([
      '1 chicken',
      '2 cups rice',
    ]);
    expect(ingredients.every((row) => row.section === null)).toBe(true);
    expect(ingredients.map((row) => row.sortOrder).sort()).toEqual([0, 1]);

    const steps = await testDb.db
      .select()
      .from(recipeSteps)
      .where(eq(recipeSteps.recipeId, recipeId));
    expect(steps.map((row) => row.text).sort()).toEqual(['Mix chili', 'Serve']);
    expect(steps.every((row) => row.section === 'Sauce')).toBe(true);
    expect(steps.every((row) => row.sourceLocale === 'en')).toBe(true);

    // Pending image became a family-owned file; the pending row is gone.
    const [pending] = await testDb.db
      .select()
      .from(pendingFiles)
      .where(eq(pendingFiles.id, imageId));
    expect(pending).toBeUndefined();

    const [file] = await testDb.db
      .select()
      .from(files)
      .where(eq(files.id, imageId));
    expect(file).toMatchObject({
      id: imageId,
      key: imageId,
      familyId: FAMILY_ID,
      contentType: 'image/png',
      size: 4,
      status: 'ready',
    });

    // Translation rows for replaced children are invalidated.
    const translations = await testDb.db
      .select()
      .from(contentTranslations)
      .where(
        and(
          eq(contentTranslations.entityType, 'recipeIngredient'),
          eq(contentTranslations.entityId, 'old_ingredient'),
        ),
      );
    expect(translations).toHaveLength(0);

    // The promoted file is readable through the authenticated file route.
    const read = await app.request(`/api/v1/files/${imageId}`, {
      headers: { 'x-test-user-id': USER_ID },
    });
    expect(read.status).toBe(200);
    expect(new Uint8Array(await read.arrayBuffer())).toEqual(
      new Uint8Array([1, 2, 3, 4]),
    );

    const anonymous = await app.request(`/api/v1/files/${imageId}`);
    expect(anonymous.status).toBe(401);
  });

  it('stores the original beside a translated recipe', async () => {
    await seedJob();
    const { leaseToken } = await claim();
    const original = {
      locale: 'zh',
      title: '鸡饭',
      ingredients: ['米', '鸡'],
      steps: ['拌辣椒', '上桌'],
    };

    const res = await postJson('/complete', { ...(await completeBody(leaseToken)), original });
    expect(res.status).toBe(200);

    const recipe = await recipeRow();
    expect(recipe.original).toEqual(original);
    expect(recipe.titleLocale).toBe('en');
    expect(recipe.sourceLanguage).toBe('zh');
  });

  it('rejects a stale lease without writing anything', async () => {
    await seedJob();
    const { leaseToken } = await claim();

    // A sweeper re-queues the job; the old callback now loses the race.
    await testDb.db
      .update(recipeImportJobs)
      .set({ status: 'queued', leaseToken: null, leaseExpiresAt: null })
      .where(eq(recipeImportJobs.id, JOB_ID));

    const res = await postJson('/complete', await completeBody(leaseToken));
    expect(res.status).toBe(409);
    expect((await recipeRow()).title).toBe('');
    expect((await jobRow()).status).toBe('queued');
  });

  it('rejects an unknown image storage id', async () => {
    await seedJob();
    const { leaseToken } = await claim();
    const res = await postJson(
      '/complete',
      await completeBody(leaseToken, 'not-a-known-image'),
    );
    expect(res.status).toBe(400);
  });

  it('rejects an image owned by another family', async () => {
    await seedJob();
    await testDb.db.insert(users).values({ id: 'user_b', createdAt: NOW });
    await testDb.db.insert(families).values({
      id: 'fam_b',
      name: 'Household B',
      ownerUserId: 'user_b',
      inviteToken: 'invite_b',
      createdAt: NOW,
    });
    await testDb.db.insert(files).values({
      id: 'other-family-image',
      key: 'other-family-image',
      familyId: 'fam_b',
      contentType: 'image/png',
      size: 4,
      status: 'ready',
      createdAt: NOW,
    });

    const { leaseToken } = await claim();
    const res = await postJson(
      '/complete',
      await completeBody(leaseToken, 'other-family-image'),
    );
    expect(res.status).toBe(400);
    expect((await recipeRow()).sourceImageStorageId).toBeNull();
  });

  it('supports the legacy flat ingredients/steps payload', async () => {
    await seedJob();
    const { leaseToken } = await claim();
    const res = await postJson('/complete', {
      jobId: JOB_ID,
      leaseToken,
      title: 'Soup',
      ingredients: ['water', 'salt'],
      steps: ['Boil'],
    });
    expect(res.status).toBe(200);

    const steps = await testDb.db
      .select()
      .from(recipeSteps)
      .where(eq(recipeSteps.recipeId, RECIPE_ID));
    expect(steps).toHaveLength(1);
    expect(steps[0].section).toBeNull();
    expect((await recipeRow()).ingredientCount).toBe(2);
  });
});

describe('POST /recipe-worker/fail', () => {
  it('marks the job failed and clears the lease', async () => {
    await seedJob();
    const { leaseToken } = await claim();

    const res = await postJson('/fail', {
      jobId: JOB_ID,
      leaseToken,
      errorCode: 'source_unavailable',
      message: 'x'.repeat(600),
    });
    expect(res.status).toBe(200);

    const job = await jobRow();
    expect(job.status).toBe('failed');
    expect(job.stage).toBe('failed');
    expect(job.leaseToken).toBeNull();
    expect(job.leaseExpiresAt).toBeNull();
    expect(job.lastErrorCode).toBe('source_unavailable');
    expect(job.lastErrorMessage).toHaveLength(500);
  });

  it('ignores a report from a worker that no longer holds the lease', async () => {
    await seedJob({
      status: 'processing',
      leaseToken: 'real-lease',
      leaseExpiresAt: Date.now() + 60_000,
    });

    const res = await postJson('/fail', {
      jobId: JOB_ID,
      leaseToken: 'stale-lease',
      errorCode: 'processing_failed',
      message: 'boom',
    });
    expect(res.status).toBe(200);

    const job = await jobRow();
    expect(job.status).toBe('processing');
    expect(job.leaseToken).toBe('real-lease');
  });
});

describe('sweepRecipeJobs', () => {
  function fetchStub() {
    return vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response(null, { status: 202 }),
    );
  }

  it('redispatches queued and expired jobs once, with the bearer secret', async () => {
    const queued = await seedJob({ id: 'job_queued', createdAt: NOW - 3000 });
    await seedJob({
      id: 'job_expired',
      status: 'processing',
      stage: 'transcribing',
      attemptCount: 2,
      leaseToken: 'dead:lease',
      leaseExpiresAt: Date.now() - 1000,
      createdAt: NOW - 2000,
    });
    await seedJob({
      id: 'job_fresh',
      status: 'processing',
      stage: 'reading_source',
      attemptCount: 1,
      leaseToken: 'live:lease',
      leaseExpiresAt: Date.now() + 120_000,
      createdAt: NOW - 1000,
    });

    const fetchMock = fetchStub();
    const result = await sweepRecipeJobs(testDb.db, {
      workerUrl: 'http://worker.test/',
      workerSecret: SECRET,
      fetch: fetchMock as unknown as typeof fetch,
    });

    expect(result).toMatchObject({
      redispatched: 2,
      expiredLeases: 1,
      failed: 0,
      skipped: 0,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(urls).toEqual([
      'http://worker.test/jobs/recipe',
      'http://worker.test/jobs/recipe',
    ]);
    const init = fetchMock.mock.calls[0][1];
    expect(init).toMatchObject({
      method: 'POST',
      headers: {
        Authorization: `Bearer ${SECRET}`,
        'Content-Type': 'application/json',
      },
    });
    const payloads = fetchMock.mock.calls.map(([, request]) =>
      JSON.parse(String(request?.body)),
    );
    expect(payloads.map((payload) => payload.jobId).sort()).toEqual([
      'job_expired',
      queued.jobId,
    ]);

    const expired = await jobRow('job_expired');
    expect(expired.status).toBe('queued');
    expect(expired.stage).toBe('queued');
    expect(expired.leaseToken).toBeNull();
    expect(expired.attemptCount).toBe(2);

    const fresh = await jobRow('job_fresh');
    expect(fresh.status).toBe('processing');
    expect(fresh.leaseToken).toBe('live:lease');
  });

  it('stops dispatching a job after its attempt budget is exhausted', async () => {
    await seedJob({
      id: 'job_exhausted',
      attemptCount: MAX_RECIPE_JOB_ATTEMPTS,
      leaseToken: null,
      leaseExpiresAt: null,
    });

    const fetchMock = fetchStub();
    const result = await sweepRecipeJobs(testDb.db, {
      workerUrl: 'http://worker.test',
      workerSecret: SECRET,
      fetch: fetchMock as unknown as typeof fetch,
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      redispatched: 0,
      expiredLeases: 0,
      failed: 1,
    });

    const job = await jobRow('job_exhausted');
    expect(job.status).toBe('failed');
    expect(job.stage).toBe('failed');
    expect(job.lastErrorCode).toBe('attempts_exhausted');
  });

  it('is a no-op when the worker is not configured', async () => {
    await seedJob();
    const fetchMock = fetchStub();
    const result = await sweepRecipeJobs(testDb.db, {
      workerUrl: null,
      workerSecret: null,
      fetch: fetchMock as unknown as typeof fetch,
    });

    expect(result).toMatchObject({ redispatched: 0, skipped: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await jobRow()).status).toBe('queued');
  });

  it('counts a rejected dispatch as skipped and leaves the job queued', async () => {
    await seedJob();
    const fetchMock = vi.fn(
      async () => new Response('nope', { status: 503 }),
    );
    const result = await sweepRecipeJobs(testDb.db, {
      workerUrl: 'http://worker.test',
      workerSecret: SECRET,
      fetch: fetchMock as unknown as typeof fetch,
    });

    expect(result).toMatchObject({ redispatched: 0, skipped: 1 });
    expect((await jobRow()).status).toBe('queued');
  });
});

describe('processPendingTranslations (cron)', () => {
  it('drains a pending translation through the L4b service', async () => {
    const taskId = randomUUID();
    await testDb.db.insert(tasks).values({
      id: taskId,
      familyId: FAMILY_ID,
      title: 'Buy milk',
      titleLocale: 'en',
      status: 'pending',
      createdBy: USER_ID,
      createdAt: NOW,
    });
    await testDb.db.insert(contentTranslations).values({
      id: randomUUID(),
      familyId: FAMILY_ID,
      entityType: 'task',
      entityId: taskId,
      field: 'title',
      targetLocale: 'id',
      sourceHash: createHash('sha256').update('Buy milk').digest('hex'),
      generation: 1,
      status: 'pending',
      leaseExpiresAt: null,
      updatedAt: NOW,
    });

    const translate: TranslateBatch = async (inputs) =>
      inputs.map((input) => ({
        id: input.id,
        detectedSourceLocale: 'en',
        normalizedSource: input.text,
        translatedText: `[id] ${input.text}`,
        sourceIsTarget: false,
        provider: 'openrouter',
        model: 'test-model',
      }));

    const result = await processPendingTranslations(testDb.db, { limit: 5 }, {
      translate,
    });

    expect(result.claimed).toBe(1);
    expect(result.ready).toBe(1);

    const [row] = await testDb.db
      .select()
      .from(contentTranslations)
      .where(eq(contentTranslations.entityId, taskId));
    expect(row.status).toBe('ready');
    expect(row.translatedText).toBe('[id] Buy milk');
  });
});
