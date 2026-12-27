import { Hono } from 'hono';
import type { Context } from 'hono';
import type { z } from 'zod';
import {
  adjustGroceryCountSchema,
  createGroceryItemSchema,
  groceryListQuerySchema,
} from '@bluetape/core/contracts/grocery';
import type { Database } from '../db/client.js';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import { singaporeToday } from '../lib/date.js';
import { AppError } from '../lib/errors.js';
import { parseJsonBody } from '../lib/validate.js';
import {
  addGroceryItem,
  adjustGroceryCount,
  getGroceryItem,
  listPendingGroceryItems,
  markGroceryItemBought,
  removeGroceryItem,
  unmarkGroceryItemBought,
} from '../services/grocery.js';
import { requireActiveFamily } from '../services/today.js';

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

/** Shopping-list routes, mounted at `/grocery-items`. */
export function createGroceryRoutes(db: Database): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/', async (c) => {
    const userId = requireUserId(c);
    const query = parseQuery(c, groceryListQuerySchema);
    const { familyId } = await requireActiveFamily(db, userId);
    return c.json(
      await listPendingGroceryItems(
        db,
        userId,
        familyId,
        query.currentDate ?? singaporeToday(),
      ),
    );
  });

  routes.get('/:id', async (c) => {
    const userId = requireUserId(c);
    const { familyId } = await requireActiveFamily(db, userId);
    return c.json(
      await getGroceryItem(db, userId, familyId, c.req.param('id')),
    );
  });

  routes.post('/', async (c) => {
    const userId = requireUserId(c);
    const input = await parseJsonBody(c, createGroceryItemSchema);
    const { familyId } = await requireActiveFamily(db, userId);
    return c.json(await addGroceryItem(db, userId, familyId, input), 201);
  });

  routes.post('/:id/bought', async (c) => {
    const userId = requireUserId(c);
    const { familyId } = await requireActiveFamily(db, userId);
    return c.json(
      await markGroceryItemBought(db, userId, familyId, c.req.param('id')),
    );
  });

  routes.post('/:id/unbought', async (c) => {
    const userId = requireUserId(c);
    const { familyId } = await requireActiveFamily(db, userId);
    return c.json(
      await unmarkGroceryItemBought(db, userId, familyId, c.req.param('id')),
    );
  });

  routes.post('/:id/count', async (c) => {
    const userId = requireUserId(c);
    const input = await parseJsonBody(c, adjustGroceryCountSchema);
    const { familyId } = await requireActiveFamily(db, userId);
    return c.json(
      await adjustGroceryCount(
        db,
        userId,
        familyId,
        c.req.param('id'),
        input.delta,
      ),
    );
  });

  routes.delete('/:id', async (c) => {
    const userId = requireUserId(c);
    const { familyId } = await requireActiveFamily(db, userId);
    await removeGroceryItem(db, userId, familyId, c.req.param('id'));
    return c.body(null, 204);
  });

  return routes;
}
