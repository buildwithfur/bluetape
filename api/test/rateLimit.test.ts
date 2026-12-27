import { Hono } from 'hono';
import { expect, it } from 'vitest';
import type { AppEnv } from '../src/auth/middleware.js';
import { AppError } from '../src/lib/errors.js';
import { limitPerUser } from '../src/lib/rateLimit.js';

it('caps each person separately and lets them back in after the window', async () => {
  let time = 0;
  const app = new Hono<AppEnv>();
  app.onError((error, c) => c.body(null, error instanceof AppError ? error.status : 500));
  app.use(async (c, next) => {
    c.set('userId', c.req.header('x-user'));
    await next();
  });
  app.use(limitPerUser({ max: 2, windowMs: 1000 }, () => time));
  app.get('/', (c) => c.body(null, 204));
  const call = async (user: string) =>
    (await app.request('/', { headers: { 'x-user': user } })).status;

  expect([await call('a'), await call('a'), await call('a')]).toEqual([204, 204, 429]);
  expect(await call('b')).toBe(204);
  time = 1000;
  expect(await call('a')).toBe(204);
});
