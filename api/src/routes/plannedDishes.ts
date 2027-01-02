import { Hono } from 'hono';
import {
  dateRangeSchema,
  linkRecipeSchema,
  saveDishesSchema,
} from '@bluetape/core/contracts/meals';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import type { Database } from '../db/client.js';
import { parseJsonBody, parseQuery } from '../lib/validate.js';
import {
  linkRecipe,
  listPlannedDishes,
  removePlannedDish,
  resetPlannedDishes,
  savePlannedDishes,
} from '../services/plannedDishes.js';
import { requireActiveFamily } from '../services/today.js';

/** The family's meal plan, mounted at `/planned-dishes`. */
export function createPlannedDishRoutes(db: Database): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/', async (c) => {
    const userId = requireUserId(c);
    const range = parseQuery(c, dateRangeSchema);
    const { familyId } = await requireActiveFamily(db, userId);
    return c.json(await listPlannedDishes(db, userId, familyId, range));
  });

  routes.post('/', async (c) => {
    const userId = requireUserId(c);
    const input = await parseJsonBody(c, saveDishesSchema);
    const { familyId } = await requireActiveFamily(db, userId);
    return c.json(await savePlannedDishes(db, userId, familyId, input), 201);
  });

  routes.delete('/', async (c) => {
    const userId = requireUserId(c);
    const range = parseQuery(c, dateRangeSchema);
    const { familyId } = await requireActiveFamily(db, userId);
    await resetPlannedDishes(db, userId, familyId, range);
    return c.body(null, 204);
  });

  routes.patch('/:id', async (c) => {
    const userId = requireUserId(c);
    const { recipeId } = await parseJsonBody(c, linkRecipeSchema);
    const { familyId } = await requireActiveFamily(db, userId);
    return c.json(
      await linkRecipe(db, userId, familyId, c.req.param('id'), recipeId),
    );
  });

  routes.delete('/:id', async (c) => {
    const userId = requireUserId(c);
    const { familyId } = await requireActiveFamily(db, userId);
    await removePlannedDish(db, userId, familyId, c.req.param('id'));
    return c.body(null, 204);
  });

  return routes;
}
