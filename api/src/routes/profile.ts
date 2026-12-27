import { Hono } from 'hono';
import {
  ensureProfileSchema,
  createProfileSchema,
  updateProfileSchema,
} from '@bluetape/core/contracts';
import type { Database } from '../db/client.js';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import { parseJsonBody } from '../lib/validate.js';
import {
  createProfile,
  ensureProfile,
  readProfile,
  updateProfile,
} from '../services/profile.js';

export function createProfileRoutes(db: Database): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/', async (c) => {
    const userId = requireUserId(c);
    return c.json(await readProfile(db, userId));
  });

  routes.post('/', async (c) => {
    const userId = requireUserId(c);
    const input = await parseJsonBody(c, createProfileSchema);
    return c.json(await createProfile(db, userId, input), 201);
  });

  routes.post('/ensure', async (c) => {
    const userId = requireUserId(c);
    const input = await parseJsonBody(c, ensureProfileSchema);
    return c.json(await ensureProfile(db, userId, input));
  });

  routes.patch('/', async (c) => {
    const userId = requireUserId(c);
    const input = await parseJsonBody(c, updateProfileSchema);
    return c.json(await updateProfile(db, userId, input));
  });

  return routes;
}
