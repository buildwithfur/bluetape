import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { AuthProvider } from '../src/auth/provider.js';
import { createDb } from '../src/db/client.js';
import { APP_VERSION } from '../src/version.js';

const workingDb = async () => {};

const failingDb = async () => {
  throw new Error('connect ECONNREFUSED');
};

// Health and 404 routes never touch the database. A lazily-created pool with
// an intentionally unreachable URL proves that without requiring Postgres.
const { pool, db } = createDb(
  'postgres://health:health@127.0.0.1:1/health-only',
);

const denyAuth: AuthProvider = {
  async authenticate() {
    return null;
  },
};

const makeApp = (checkDb: () => Promise<void>) =>
  createApp({ checkDb, db, authProvider: denyAuth });

afterAll(async () => {
  await pool.end();
});

describe('GET /health', () => {
  it('returns 200 and the health payload when the database answers', async () => {
    const app = makeApp(workingDb);

    const response = await app.request('/health');

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(response.headers.get('x-request-id')).toBeTruthy();
    await expect(response.json()).resolves.toEqual({
      ok: true,
      db: 'ok',
      version: APP_VERSION,
    });
  });

  it('returns 503 and reports db error when the database does not answer', async () => {
    const app = makeApp(failingDb);

    const response = await app.request('/health');

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      ok: false,
      db: 'error',
      version: APP_VERSION,
    });
  });

  it('echoes a caller-supplied request id', async () => {
    const app = makeApp(workingDb);

    const response = await app.request('/health', {
      headers: { 'x-request-id': 'test-request-id' },
    });

    expect(response.headers.get('x-request-id')).toBe('test-request-id');
  });
});

describe('JSON error envelope', () => {
  it('returns a 404 envelope for unknown routes', async () => {
    const app = makeApp(workingDb);

    const response = await app.request('/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).toContain('application/json');
    const body = (await response.json()) as {
      error: { code: string; message: string; requestId?: string };
    };
    expect(body.error.code).toBe('not_found');
    expect(body.error.message).toBe('Route not found');
    expect(body.error.requestId).toBeTruthy();
  });
});
