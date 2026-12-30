import { Hono } from 'hono';
import { suggestMealsSchema } from '@bluetape/core/contracts/meals';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import type { Database } from '../db/client.js';
import type { Complete } from '../lib/openrouter.js';
import { parseJsonBody } from '../lib/validate.js';
import { suggestMeals } from '../services/mealSuggestions.js';
import { requireActiveFamily } from '../services/today.js';

/** Dish ideas for empty meals, mounted at `/meal-suggestions`. */
export function createMealSuggestionRoutes(
  db: Database,
  { complete }: { complete?: Complete } = {},
): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.post('/', async (c) => {
    const userId = requireUserId(c);
    const input = await parseJsonBody(c, suggestMealsSchema);
    const { familyId } = await requireActiveFamily(db, userId);
    return c.json(
      await suggestMeals(db, userId, familyId, input, {
        complete,
        signal: c.req.raw.signal,
      }),
    );
  });

  return routes;
}
