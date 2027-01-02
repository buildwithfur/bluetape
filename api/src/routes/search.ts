import { Hono } from 'hono';
import { searchQuerySchema } from '@bluetape/core/contracts/today';
import type { Database } from '../db/client.js';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import { AppError } from '../lib/errors.js';
import { searchFamily } from '../services/search.js';

/**
 * Family-scoped search, mounted at `/api/v1/search` so the route is
 * `GET /api/v1/search?q=`.
 */
export function createSearchRoutes(db: Database): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/', async (c) => {
    const userId = requireUserId(c);
    const result = searchQuerySchema.safeParse(c.req.query());
    if (!result.success) {
      throw new AppError(
        400,
        'bad_request',
        'Invalid query parameters',
        result.error.issues,
      );
    }
    return c.json(await searchFamily(db, userId, result.data.q));
  });

  return routes;
}
