import { Hono } from 'hono';
import type { Database } from '../db/client.js';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import { wikiTargetMap } from '../services/pages.js';

/** Wiki target lookup used by `[[link]]` autocomplete and rendering. */
export function createWikiRoutes(db: Database): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/targets', async (c) => {
    const userId = requireUserId(c);
    return c.json(await wikiTargetMap(db, userId));
  });

  return routes;
}
