import { Hono } from 'hono';
import type { Context } from 'hono';
import type { z } from 'zod';
import {
  syncQuerySchema,
  upcomingQuerySchema,
} from '@bluetape/core/contracts/today';
import type { Database } from '../db/client.js';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import { AppError } from '../lib/errors.js';
import { getSync, getUpcoming } from '../services/today.js';

/** Parses query-string values; failures are 400 `bad_request`. */
function parseQuery<TSchema extends z.ZodType>(
  c: Context<AppEnv>,
  schema: TSchema,
): z.infer<TSchema> {
  const result = schema.safeParse(c.req.query());
  if (!result.success) {
    throw new AppError(
      400,
      'bad_request',
      'Invalid query parameters',
      result.error.issues,
    );
  }
  return result.data;
}

/**
 * The Today aggregate, mounted at `/api/v1` so the route is `GET /api/v1/sync`.
 * The family comes from the caller's profile/membership, never the request.
 */
export function createSyncRoutes(db: Database): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/sync', async (c) => {
    const userId = requireUserId(c);
    const query = parseQuery(c, syncQuerySchema);
    return c.json(await getSync(db, userId, query));
  });

  return routes;
}

/**
 * The "upcoming" list, mounted at `/api/v1/today` so the route is
 * `GET /api/v1/today/upcoming`.
 */
export function createTodayRoutes(db: Database): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/upcoming', async (c) => {
    const userId = requireUserId(c);
    const query = parseQuery(c, upcomingQuerySchema);
    return c.json(await getUpcoming(db, userId, query.afterDate));
  });

  return routes;
}
