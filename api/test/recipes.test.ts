import { Hono } from 'hono';
import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AI_CONSENT_VERSION } from '@bluetape/core/contracts';
import type {
  CreateRecipeImportResult,
  Recipe,
  RecipeDetail,
  RecipeImportDetail,
  RecipeImportJob,
  RecipeImportRow,
  RecipeImportsForRecipe,
} from '@bluetape/core/contracts/recipes';
import { createRecipeRoutes } from '../src/routes/recipes.js';
import type { AppEnv } from '../src/auth/middleware.js';
import { AppError } from '../src/lib/errors.js';
import {
  familyMembers,
  families,
  recipeImportJobs,
  recipeIngredients,
  recipes,
  recipeSteps,
  userProfiles,
  users,
} from '../src/db/schema.js';
import type { RecipeWorkerConfig } from '../src/services/recipes.js';
import { createTestDatabase, type TestDatabase } from './helpers/db.js';

const USER_HEADER = 'x-test-user-id';
const WORKER: RecipeWorkerConfig = {
  url: 'http://recipe-worker.test',
  secret: 'worker-secret',
};

let testDb: TestDatabase;

beforeAll(async () => {
  testDb = await createTestDatabase();
  app = createTestApp();
});

beforeEach(async () => {
  await testDb.reset();
  vi.unstubAllGlobals();
  app = createTestApp();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

afterAll(async () => {
  await testDb.close();
});

// ─── Harness ────────────────────────────────────────────────────────

function createTestApp(worker: RecipeWorkerConfig | null = WORKER) {
  const app = new Hono<AppEnv>();

  // The production app mounts `authMiddleware`; tests mount the routes with the
  // same context variable so services run their real permission checks.
  app.use('*', async (c, next) => {
    const userId = c.req.header(USER_HEADER)?.trim();
    if (userId) c.set('userId', userId);
    await next();
  });
  app.route('/api/v1', createRecipeRoutes(testDb.db, { worker }));

  app.onError((error, c) => {
    if (error instanceof AppError) {
      return c.json(
        { error: { code: error.code, message: error.message } },
        error.status,
      );
    }
    return c.json(
      { error: { code: 'internal_error', message: error.message } },
      500,
    );
  });

  return app;
}

let app: ReturnType<typeof createTestApp>;

function request(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  userId?: string,
  body?: unknown,
): Promise<Response> {
  const headers = new Headers();
  if (userId) headers.set(USER_HEADER, userId);
  if (body !== undefined) headers.set('content-type', 'application/json');
  return Promise.resolve(
    app.request(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
}

async function bodyOf<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

function stubWorkerFetch() {
  const fetchMock = vi.fn(async () => new Response(null, { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

// ─── Seed ───────────────────────────────────────────────────────────

async function seedFamilies(): Promise<void> {
  const now = Date.now();
  await testDb.db.insert(users).values(
    ['u_owner', 'u_admin', 'u_member', 'u_member2', 'u_other'].map((id) => ({
      id,
      createdAt: now,
    })),
  );
  await testDb.db.insert(families).values([
    {
      id: 'fam_a',
      name: 'Household A',
      ownerUserId: 'u_owner',
      inviteToken: 'invite_a',
      createdAt: now,
    },
    {
      id: 'fam_b',
      name: 'Household B',
      ownerUserId: 'u_other',
      inviteToken: 'invite_b',
      createdAt: now,
    },
  ]);
  await testDb.db.insert(familyMembers).values([
    {
      id: 'm_owner',
      familyId: 'fam_a',
      userId: 'u_owner',
      role: 'admin',
      displayName: 'Owner',
      joinedAt: now,
    },
    {
      id: 'm_admin',
      familyId: 'fam_a',
      userId: 'u_admin',
      role: 'admin',
      displayName: 'Admin',
      joinedAt: now,
    },
    {
      id: 'm_member',
      familyId: 'fam_a',
      userId: 'u_member',
      role: 'user',
      displayName: 'Member',
      joinedAt: now,
    },
    {
      id: 'm_member2',
      familyId: 'fam_a',
      userId: 'u_member2',
      role: 'user',
      displayName: 'Other member',
      joinedAt: now,
    },
    {
      id: 'm_other',
      familyId: 'fam_b',
      userId: 'u_other',
      role: 'admin',
      displayName: 'Other family',
      joinedAt: now,
    },
  ]);
  await testDb.db.insert(userProfiles).values([
    {
      id: 'p_owner',
      userId: 'u_owner',
      displayName: 'Owner',
      locale: 'en',
      aiConsentAt: now,
      aiConsentVersion: AI_CONSENT_VERSION,
      currentFamilyId: 'fam_a',
    },
    {
      id: 'p_admin',
      userId: 'u_admin',
      displayName: 'Admin',
      locale: 'en',
      aiConsentAt: now,
      aiConsentVersion: AI_CONSENT_VERSION,
      currentFamilyId: 'fam_a',
    },
    {
      id: 'p_member',
      userId: 'u_member',
      displayName: 'Member',
      locale: 'en',
      aiConsentAt: now,
      aiConsentVersion: AI_CONSENT_VERSION,
      currentFamilyId: 'fam_a',
    },
    {
      id: 'p_member2',
      userId: 'u_member2',
      displayName: 'Other member',
      locale: 'en',
      aiConsentAt: now,
      aiConsentVersion: AI_CONSENT_VERSION,
      currentFamilyId: 'fam_a',
    },
    {
      id: 'p_other',
      userId: 'u_other',
      displayName: 'Other family',
      locale: 'en',
      aiConsentAt: now,
      aiConsentVersion: AI_CONSENT_VERSION,
      currentFamilyId: 'fam_b',
    },
  ]);
}

async function createImport(
  userId = 'u_member',
  url = 'https://www.tiktok.com/@chef/video/123?utm_source=feed#top',
): Promise<CreateRecipeImportResult> {
  const response = await request('POST', '/api/v1/recipe-imports', userId, {
    url,
  });
  expect(response.status).toBe(201);
  return bodyOf<CreateRecipeImportResult>(response);
}

/** Marks a job as a failed worker run so retry/discard paths can be tested. */
async function markJob(
  jobId: string,
  patch: Partial<typeof recipeImportJobs.$inferInsert>,
): Promise<void> {
  await testDb.db
    .update(recipeImportJobs)
    .set(patch)
    .where(eq(recipeImportJobs.id, jobId));
}

// ─── Imports ────────────────────────────────────────────────────────

describe('recipe imports', () => {
  it('requires authentication', async () => {
    const response = await request('GET', '/api/v1/recipes');
    expect(response.status).toBe(401);
    const body = await bodyOf<{ error: { code: string } }>(response);
    expect(body.error.code).toBe('unauthorized');
  });

  it('creates a draft recipe and queued job, then dispatches the worker', async () => {
    await seedFamilies();
    const fetchMock = stubWorkerFetch();

    const result = await createImport();
    expect(result.kind).toBe('import');
    expect(result.jobId).toBeTruthy();

    const [recipe] = await testDb.db
      .select()
      .from(recipes)
      .where(eq(recipes.id, result.recipeId));
    expect(recipe).toMatchObject({
      status: 'draft',
      familyId: 'fam_a',
      title: '',
      sourceType: 'tiktok',
      sourceDomain: 'tiktok.com',
      sourceUrl: 'https://www.tiktok.com/@chef/video/123',
      normalizedSourceUrl: 'https://www.tiktok.com/@chef/video/123',
      ingredientCount: 0,
      stepCount: 0,
      createdBy: 'u_member',
    });

    const [job] = await testDb.db
      .select()
      .from(recipeImportJobs)
      .where(eq(recipeImportJobs.id, result.jobId!));
    expect(job).toMatchObject({
      familyId: 'fam_a',
      recipeId: result.recipeId,
      status: 'queued',
      stage: 'queued',
      attemptCount: 0,
      targetLocale: 'en',
      createdBy: 'u_member',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe('http://recipe-worker.test/jobs/recipe');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe(
      'Bearer worker-secret',
    );
    expect(JSON.parse(String(init.body))).toEqual({ jobId: result.jobId });
  });

  it('returns 201 and leaves the job queued when worker env is missing', async () => {
    await seedFamilies();
    const fetchMock = stubWorkerFetch();
    app = createTestApp(null);

    const result = await createImport();
    expect(result.kind).toBe('import');

    const [job] = await testDb.db
      .select()
      .from(recipeImportJobs)
      .where(eq(recipeImportJobs.id, result.jobId!));
    expect(job?.status).toBe('queued');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects malformed and non-http URLs with 400', async () => {
    await seedFamilies();

    for (const url of ['not a url', 'ftp://example.com/recipe', 'javascript:alert(1)']) {
      const response = await request('POST', '/api/v1/recipe-imports', 'u_member', {
        url,
      });
      expect(response.status).toBe(400);
      const body = await bodyOf<{ error: { code: string } }>(response);
      expect(body.error.code).toBe('bad_request');
    }

    const missing = await request('POST', '/api/v1/recipe-imports', 'u_member', {});
    expect(missing.status).toBe(400);
  });

  it('returns the existing recipe for an already published URL', async () => {
    await seedFamilies();
    stubWorkerFetch();
    const first = await createImport();

    const publish = await request(
      'POST',
      `/api/v1/recipe-imports/${first.jobId}/publish`,
      'u_member',
      {
        title: 'Adobo',
        sections: [{ name: '', ingredients: ['chicken'], steps: ['cook'] }],
      },
    );
    expect(publish.status).toBe(200);

    const response = await request(
      'POST',
      '/api/v1/recipe-imports',
      'u_member',
      { url: 'https://www.tiktok.com/@chef/video/123' },
    );
    expect(response.status).toBe(200);
    await expect(bodyOf<CreateRecipeImportResult>(response)).resolves.toMatchObject({
      kind: 'recipe',
      recipeId: first.recipeId,
    });
  });

  it('reads one import with job, recipe, and grouped sections', async () => {
    await seedFamilies();
    stubWorkerFetch();
    const created = await createImport();

    const response = await request(
      'GET',
      `/api/v1/recipe-imports/${created.jobId}`,
      'u_member',
    );
    expect(response.status).toBe(200);
    const detail = await bodyOf<RecipeImportDetail>(response);
    expect(Object.keys(detail).sort()).toEqual(['job', 'recipe', 'sections']);
    expect(detail.job.id).toBe(created.jobId);
    expect(detail.recipe.id).toBe(created.recipeId);
    expect(detail.sections).toEqual([]);

    const crossFamily = await request(
      'GET',
      `/api/v1/recipe-imports/${created.jobId}`,
      'u_other',
    );
    expect(crossFamily.status).toBe(404);

    const nonManager = await request(
      'GET',
      `/api/v1/recipe-imports/${created.jobId}`,
      'u_member2',
    );
    expect(nonManager.status).toBe(403);
  });

  it('lists pending imports newest first, scoped to the active family', async () => {
    await seedFamilies();
    stubWorkerFetch();
    const first = await createImport('u_member', 'https://example.com/one');
    const second = await createImport('u_member', 'https://example.com/two');

    const response = await request('GET', '/api/v1/recipe-imports', 'u_owner');
    expect(response.status).toBe(200);
    const jobs = await bodyOf<RecipeImportRow[]>(response);
    expect(jobs.map((job) => job.id)).toEqual([second.jobId, first.jobId]);
    // Nothing has been read yet, so there is no title.
    expect(jobs.map((job) => job.title)).toEqual(['', '']);

    // Another member can't open them, so they aren't listed.
    const member = await request('GET', '/api/v1/recipe-imports', 'u_member2');
    await expect(bodyOf<RecipeImportJob[]>(member)).resolves.toEqual([]);

    const otherFamily = await request(
      'GET',
      '/api/v1/recipe-imports',
      'u_other',
    );
    await expect(bodyOf<RecipeImportJob[]>(otherFamily)).resolves.toEqual([]);
  });
});

// ─── Publish ────────────────────────────────────────────────────────

const PUBLISH_BODY = {
  title: 'Chicken Adobo',
  sections: [
    {
      name: 'Main',
      ingredients: ['1 kg chicken', '1/2 cup soy sauce'],
      steps: ['Marinate the chicken', 'Simmer for 30 minutes'],
    },
    {
      name: 'Sauce',
      ingredients: ['1/2 cup vinegar'],
      steps: ['Reduce the sauce'],
    },
  ],
  notes: 'Family favourite',
};

describe('publish', () => {
  it('enforces importer/admin/owner permissions', async () => {
    await seedFamilies();
    stubWorkerFetch();
    const created = await createImport();

    const path = `/api/v1/recipe-imports/${created.jobId}/publish`;
    for (const userId of ['u_member2', 'u_other']) {
      const response = await request('POST', path, userId, PUBLISH_BODY);
      expect([403, 404]).toContain(response.status);
    }

    const owner = await request('POST', path, 'u_owner', PUBLISH_BODY);
    expect(owner.status).toBe(200);
  });

  it('publishes children, counts, search text, job state, and review stamps', async () => {
    await seedFamilies();
    stubWorkerFetch();
    const created = await createImport();

    const response = await request(
      'POST',
      `/api/v1/recipe-imports/${created.jobId}/publish`,
      'u_member',
      PUBLISH_BODY,
    );
    expect(response.status).toBe(200);
    const detail = await bodyOf<RecipeDetail>(response);
    expect(detail.recipe.status).toBe('published');
    expect(detail.recipe.title).toBe('Chicken Adobo');
    expect(detail.recipe.ingredientCount).toBe(3);
    expect(detail.recipe.stepCount).toBe(3);
    expect(detail.recipe.notes).toBe('Family favourite');
    expect(detail.recipe.reviewedAt).toBeTypeOf('number');
    expect(detail.recipe.manuallyEditedAt).toBeTypeOf('number');
    expect(detail.sections.map((section) => section.name)).toEqual([
      'Main',
      'Sauce',
    ]);
    expect(detail.sections[0]?.ingredients.map((row) => row.text)).toEqual([
      '1 kg chicken',
      '1/2 cup soy sauce',
    ]);

    const [recipeRow] = await testDb.db
      .select()
      .from(recipes)
      .where(eq(recipes.id, created.recipeId));
    expect(recipeRow?.searchText).toBe(
      'chicken adobo\n1 kg chicken\n1/2 cup soy sauce\n1/2 cup vinegar\nfamily favourite',
    );

    const [job] = await testDb.db
      .select()
      .from(recipeImportJobs)
      .where(eq(recipeImportJobs.id, created.jobId!));
    expect(job).toMatchObject({ status: 'published', stage: 'published' });

    const [ingredientCount] = await testDb.db
      .select({ id: recipeIngredients.id })
      .from(recipeIngredients)
      .where(eq(recipeIngredients.recipeId, created.recipeId));
    expect(ingredientCount).toBeTruthy();

    const [stepCount] = await testDb.db
      .select({ id: recipeSteps.id })
      .from(recipeSteps)
      .where(eq(recipeSteps.recipeId, created.recipeId));
    expect(stepCount).toBeTruthy();
  });

  it('rejects publish for an already published import', async () => {
    await seedFamilies();
    stubWorkerFetch();
    const created = await createImport();
    const path = `/api/v1/recipe-imports/${created.jobId}/publish`;
    expect((await request('POST', path, 'u_member', PUBLISH_BODY)).status).toBe(200);
    expect((await request('POST', path, 'u_member', PUBLISH_BODY)).status).toBe(409);
  });

  it('rejects publish without ingredients or steps', async () => {
    await seedFamilies();
    stubWorkerFetch();
    const created = await createImport();
    const response = await request(
      'POST',
      `/api/v1/recipe-imports/${created.jobId}/publish`,
      'u_member',
      {
        title: 'Empty',
        sections: [{ name: '', ingredients: ['chicken'], steps: [] }],
      },
    );
    expect(response.status).toBe(400);
  });
});

// ─── Recipe list + detail ───────────────────────────────────────────

describe('recipes', () => {
  it('lists only published recipes and hides drafts from non-managers', async () => {
    await seedFamilies();
    stubWorkerFetch();
    const created = await createImport();

    const draftForManager = await request(
      'GET',
      `/api/v1/recipes/${created.recipeId}`,
      'u_member',
    );
    expect(draftForManager.status).toBe(200);

    const draftForMember = await request(
      'GET',
      `/api/v1/recipes/${created.recipeId}`,
      'u_member2',
    );
    expect(draftForMember.status).toBe(404);

    const listBefore = await request('GET', '/api/v1/recipes', 'u_member2');
    await expect(bodyOf<Recipe[]>(listBefore)).resolves.toEqual([]);

    await request(
      'POST',
      `/api/v1/recipe-imports/${created.jobId}/publish`,
      'u_member',
      PUBLISH_BODY,
    );

    const listAfter = await request('GET', '/api/v1/recipes', 'u_member2');
    const published = await bodyOf<Recipe[]>(listAfter);
    expect(published.map((recipe) => recipe.id)).toEqual([created.recipeId]);
    expect(published[0]?.status).toBe('published');

    const detail = await request(
      'GET',
      `/api/v1/recipes/${created.recipeId}`,
      'u_member2',
    );
    expect(detail.status).toBe(200);
    const body = await bodyOf<RecipeDetail>(detail);
    expect(body.canManage).toBe(false);
    expect(body.sections).toHaveLength(2);

    const crossFamily = await request(
      'GET',
      `/api/v1/recipes/${created.recipeId}`,
      'u_other',
    );
    expect(crossFamily.status).toBe(404);
  });

  it('lists import history for a recipe after publish', async () => {
    await seedFamilies();
    stubWorkerFetch();
    const created = await createImport();
    await request(
      'POST',
      `/api/v1/recipe-imports/${created.jobId}/publish`,
      'u_member',
      PUBLISH_BODY,
    );

    const response = await request(
      'GET',
      `/api/v1/recipes/${created.recipeId}/imports`,
      'u_admin',
    );
    expect(response.status).toBe(200);
    const body = await bodyOf<RecipeImportsForRecipe>(response);
    expect(body.jobs.map((job) => job.id)).toEqual([created.jobId]);
    expect(body.jobs[0]?.status).toBe('published');
  });
});

// ─── Update + delete ────────────────────────────────────────────────

describe('update and delete', () => {
  it('replaces children and recomputes counts/search text', async () => {
    await seedFamilies();
    stubWorkerFetch();
    const created = await createImport();
    await request(
      'POST',
      `/api/v1/recipe-imports/${created.jobId}/publish`,
      'u_member',
      PUBLISH_BODY,
    );

    const response = await request(
      'PATCH',
      `/api/v1/recipes/${created.recipeId}`,
      'u_admin',
      {
        title: 'Adobo',
        sections: [
          {
            name: 'Updated',
            ingredients: ['chicken thighs'],
            steps: ['Braise until tender'],
          },
        ],
        notes: null,
      },
    );
    expect(response.status).toBe(200);
    const detail = await bodyOf<RecipeDetail>(response);
    expect(detail.recipe.title).toBe('Adobo');
    expect(detail.recipe.ingredientCount).toBe(1);
    expect(detail.recipe.stepCount).toBe(1);
    expect(detail.recipe.notes).toBeNull();
    expect(detail.recipe.manuallyEditedAt).toBeTypeOf('number');
    expect(detail.sections).toHaveLength(1);
    expect(detail.sections[0]?.ingredients[0]?.text).toBe('chicken thighs');

    const [row] = await testDb.db
      .select()
      .from(recipes)
      .where(eq(recipes.id, created.recipeId));
    expect(row?.searchText).toBe('adobo\nchicken thighs\n');

    const ingredients = await testDb.db
      .select()
      .from(recipeIngredients)
      .where(eq(recipeIngredients.recipeId, created.recipeId));
    expect(ingredients).toHaveLength(1);
  });

  it('keeps the original, and the language of lines the editor left alone', async () => {
    await seedFamilies();
    stubWorkerFetch();
    const created = await createImport();
    const original = {
      locale: 'zh',
      title: '咖喱鸡',
      ingredients: ['鸡肉', '盐'],
      steps: ['煮熟。'],
    };
    await testDb.db
      .update(recipes)
      .set({ original, title: 'Chicken curry', titleLocale: 'en' })
      .where(eq(recipes.id, created.recipeId));
    const section = { name: '', ingredients: ['chicken', 'salt'], steps: ['Cook it.'] };
    await request('POST', `/api/v1/recipe-imports/${created.jobId}/publish`, 'u_member', {
      title: 'Chicken curry',
      sections: [section],
    });
    await testDb.db
      .update(userProfiles)
      .set({ locale: 'id' })
      .where(eq(userProfiles.userId, 'u_admin'));

    const response = await request('PATCH', `/api/v1/recipes/${created.recipeId}`, 'u_admin', {
      title: 'Chicken curry',
      sections: [{ ...section, ingredients: ['chicken', 'garam'] }],
    });
    const detail = await bodyOf<RecipeDetail>(response);
    expect(detail.original).toEqual(original);
    expect(detail.recipe.titleLocale).toBe('en');
    expect(detail.ingredients.map((row) => row.sourceLocale)).toEqual(['en', 'id']);
  });

  it('enforces update permissions and 404s across families', async () => {
    await seedFamilies();
    stubWorkerFetch();
    const created = await createImport();
    await request(
      'POST',
      `/api/v1/recipe-imports/${created.jobId}/publish`,
      'u_member',
      PUBLISH_BODY,
    );

    const path = `/api/v1/recipes/${created.recipeId}`;
    expect(
      (await request('PATCH', path, 'u_member2', { title: 'Nope' })).status,
    ).toBe(403);
    expect(
      (await request('PATCH', path, 'u_other', { title: 'Nope' })).status,
    ).toBe(404);
    expect((await request('PATCH', path, 'u_owner', { title: 'Owner edit' })).status).toBe(
      200,
    );
  });

  it('deletes a recipe with its children and import jobs', async () => {
    await seedFamilies();
    stubWorkerFetch();
    const created = await createImport();
    await request(
      'POST',
      `/api/v1/recipe-imports/${created.jobId}/publish`,
      'u_member',
      PUBLISH_BODY,
    );

    const path = `/api/v1/recipes/${created.recipeId}`;
    expect((await request('DELETE', path, 'u_member2')).status).toBe(403);
    expect((await request('DELETE', path, 'u_other')).status).toBe(404);
    expect((await request('DELETE', path, 'u_member')).status).toBe(204);

    const remaining = await testDb.db
      .select()
      .from(recipes)
      .where(eq(recipes.id, created.recipeId));
    expect(remaining).toEqual([]);
    const children = await testDb.db
      .select()
      .from(recipeIngredients)
      .where(eq(recipeIngredients.recipeId, created.recipeId));
    expect(children).toEqual([]);
    const jobs = await testDb.db
      .select()
      .from(recipeImportJobs)
      .where(eq(recipeImportJobs.recipeId, created.recipeId));
    expect(jobs).toEqual([]);

    expect((await request('GET', path, 'u_member')).status).toBe(404);
  });
});

// ─── Retry + discard ────────────────────────────────────────────────

describe('retry and discard', () => {
  it('re-queues a failed job and increments attemptCount, then dispatches', async () => {
    await seedFamilies();
    const fetchMock = stubWorkerFetch();
    const created = await createImport();
    await markJob(created.jobId!, {
      status: 'failed',
      stage: 'failed',
      lastErrorCode: 'extract_failed',
      lastErrorMessage: 'No recipe found',
    });
    fetchMock.mockClear();

    const forbidden = await request(
      'POST',
      `/api/v1/recipe-imports/${created.jobId}/retry`,
      'u_member2',
    );
    expect(forbidden.status).toBe(403);

    const response = await request(
      'POST',
      `/api/v1/recipe-imports/${created.jobId}/retry`,
      'u_member',
    );
    expect(response.status).toBe(200);
    const job = await bodyOf<RecipeImportJob>(response);
    expect(job).toMatchObject({
      status: 'queued',
      stage: 'queued',
      attemptCount: 1,
      lastErrorCode: null,
      lastErrorMessage: null,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const again = await request(
      'POST',
      `/api/v1/recipe-imports/${created.jobId}/retry`,
      'u_member',
    );
    expect(again.status).toBe(409);
  });

  it('discards a draft import and its recipe', async () => {
    await seedFamilies();
    stubWorkerFetch();
    const created = await createImport();

    expect(
      (await request('DELETE', `/api/v1/recipe-imports/${created.jobId}`, 'u_member2'))
        .status,
    ).toBe(403);
    expect(
      (await request('DELETE', `/api/v1/recipe-imports/${created.jobId}`, 'u_other'))
        .status,
    ).toBe(404);

    const response = await request(
      'DELETE',
      `/api/v1/recipe-imports/${created.jobId}`,
      'u_member',
    );
    expect(response.status).toBe(204);

    const remainingRecipes = await testDb.db
      .select()
      .from(recipes)
      .where(eq(recipes.id, created.recipeId));
    expect(remainingRecipes).toEqual([]);
    const remainingJobs = await testDb.db
      .select()
      .from(recipeImportJobs)
      .where(and(eq(recipeImportJobs.id, created.jobId!)));
    expect(remainingJobs).toEqual([]);
  });

  it('refuses to discard a published import', async () => {
    await seedFamilies();
    stubWorkerFetch();
    const created = await createImport();
    await request(
      'POST',
      `/api/v1/recipe-imports/${created.jobId}/publish`,
      'u_member',
      PUBLISH_BODY,
    );

    const response = await request(
      'DELETE',
      `/api/v1/recipe-imports/${created.jobId}`,
      'u_member',
    );
    expect(response.status).toBe(409);
  });
});
