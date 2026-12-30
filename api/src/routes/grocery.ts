import { Hono } from 'hono';
import {
  adjustGroceryCountSchema,
  createGroceryItemSchema,
  createGroceryItemsSchema,
  groceryListQuerySchema,
} from '@bluetape/core/contracts/grocery';
import type { Database } from '../db/client.js';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import { singaporeToday } from '../lib/date.js';
import { parseJsonBody, parseQuery } from '../lib/validate.js';
import {
  addGroceryItem,
  addGroceryItems,
  adjustGroceryCount,
  getGroceryItem,
  listPendingGroceryItems,
  listRecentlyBoughtNames,
  markGroceryItemBought,
  removeGroceryItem,
  unmarkGroceryItemBought,
} from '../services/grocery.js';
import { requireActiveFamily } from '../services/today.js';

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

  routes.get('/recent', async (c) => {
    const userId = requireUserId(c);
    const { familyId } = await requireActiveFamily(db, userId);
    return c.json(await listRecentlyBoughtNames(db, userId, familyId));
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

  routes.post('/batch', async (c) => {
    const userId = requireUserId(c);
    const { items } = await parseJsonBody(c, createGroceryItemsSchema);
    const { familyId } = await requireActiveFamily(db, userId);
    return c.json(await addGroceryItems(db, userId, familyId, items), 201);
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
    await removeGroceryItem(db, userId, familyId, c.req.param('id'), {
      onlyBought: c.req.query('onlyBought') === 'true',
    });
    return c.body(null, 204);
  });

  return routes;
}
