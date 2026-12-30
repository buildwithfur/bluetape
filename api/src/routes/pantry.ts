import { Hono } from 'hono';
import { addPantryItemSchema } from '@bluetape/core/contracts/pantry';
import type { Database } from '../db/client.js';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import { parseJsonBody } from '../lib/validate.js';
import { addPantryItem, listPantry, removePantryItem } from '../services/pantry.js';

/** What the family keeps at home, mounted at `/pantry`. */
export function createPantryRoutes(db: Database): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/', async (c) => c.json(await listPantry(db, requireUserId(c))));

  routes.post('/', async (c) => {
    const userId = requireUserId(c);
    return c.json(await addPantryItem(db, userId, await parseJsonBody(c, addPantryItemSchema)), 201);
  });

  routes.delete('/:id', async (c) => {
    await removePantryItem(db, requireUserId(c), c.req.param('id'));
    return c.body(null, 204);
  });

  return routes;
}
