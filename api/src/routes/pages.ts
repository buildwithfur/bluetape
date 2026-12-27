import { Hono } from 'hono';
import {
  listPagesQuerySchema,
  savePageSchema,
} from '@bluetape/core/contracts/pages';
import type { Database } from '../db/client.js';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import { AppError } from '../lib/errors.js';
import { parseJsonBody } from '../lib/validate.js';
import {
  allTitles,
  getById,
  getBySlug,
  listAll,
  remove,
  save,
  wikiTargetMap,
} from '../services/pages.js';

/**
 * Pages + wiki-target routes, mounted at `/api/v1/pages` (the integration
 * layer mounts `wikiTargetMap` again under `/api/v1/wiki/targets`).
 *
 * The family always comes from the authenticated caller's active profile;
 * no route accepts a `familyId` body/query parameter.
 */
export function createPageRoutes(db: Database): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/', async (c) => {
    const userId = requireUserId(c);
    const parsed = listPagesQuerySchema.safeParse(c.req.query());
    if (!parsed.success) {
      throw new AppError(
        400,
        'bad_request',
        'Invalid query parameters',
        parsed.error.issues,
      );
    }
    return c.json(await listAll(db, userId, parsed.data));
  });

  // Static paths must precede `/:id`, or Hono matches them as page IDs.
  routes.get('/titles', async (c) => {
    const userId = requireUserId(c);
    return c.json(await allTitles(db, userId));
  });

  routes.get('/wiki-targets', async (c) => {
    const userId = requireUserId(c);
    return c.json(await wikiTargetMap(db, userId));
  });

  routes.get('/by-slug/:slug', async (c) => {
    const userId = requireUserId(c);
    return c.json(await getBySlug(db, userId, c.req.param('slug')));
  });

  routes.get('/:id', async (c) => {
    const userId = requireUserId(c);
    return c.json(await getById(db, userId, c.req.param('id')));
  });

  routes.post('/', async (c) => {
    const userId = requireUserId(c);
    const input = await parseJsonBody(c, savePageSchema);
    const result = await save(db, userId, input);
    return c.json(result.page, result.created ? 201 : 200);
  });

  routes.delete('/:id', async (c) => {
    const userId = requireUserId(c);
    await remove(db, userId, c.req.param('id'));
    return c.body(null, 204);
  });

  return routes;
}
