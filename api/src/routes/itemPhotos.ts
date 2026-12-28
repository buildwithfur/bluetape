import { Hono } from 'hono';
import { saveItemPhotoSchema } from '@bluetape/core/contracts/itemPhotos';
import type { Database } from '../db/client.js';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import { parseJsonBody } from '../lib/validate.js';
import { listItemPhotos, saveItemPhoto } from '../services/itemPhotos.js';

/** The family's own photos of things to buy, mounted at `/item-photos`. */
export function createItemPhotoRoutes(db: Database): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/', async (c) => c.json(await listItemPhotos(db, requireUserId(c))));

  routes.put('/', async (c) => {
    const userId = requireUserId(c);
    return c.json(await saveItemPhoto(db, userId, await parseJsonBody(c, saveItemPhotoSchema)));
  });

  return routes;
}
