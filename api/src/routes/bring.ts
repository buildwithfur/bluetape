import { Hono } from 'hono';
import { bringSchema } from '@bluetape/core/contracts/bring';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import type { Database } from '../db/client.js';
import { parseJsonBody } from '../lib/validate.js';
import { bring } from '../services/bring.js';

/** What someone made before they had an account, mounted at `/bring`. */
export function createBringRoutes(db: Database): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.post('/', async (c) => {
    await bring(db, requireUserId(c), await parseJsonBody(c, bringSchema));
    return c.body(null, 204);
  });

  return routes;
}
