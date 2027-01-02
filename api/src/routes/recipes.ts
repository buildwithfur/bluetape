import { Hono } from 'hono';
import {
  createRecipeImportSchema,
  publishRecipeImportSchema,
  updateRecipeSchema,
} from '@bluetape/core/contracts/recipes';
import type { Database } from '../db/client.js';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import { parseJsonBody } from '../lib/validate.js';
import {
  createRecipeImport,
  discardRecipeImport,
  getRecipe,
  getRecipeImport,
  listRecipeImports,
  listRecipeImportsForRecipe,
  listRecipes,
  publishRecipeImport,
  removeRecipe,
  retryRecipeImport,
  recipeWorkerFromEnv,
  updateRecipe,
  type RecipeWorkerConfig,
} from '../services/recipes.js';

export interface RecipeRoutesOptions {
  /**
   * Overrides worker dispatch configuration. Omit to resolve
   * `RECIPE_WORKER_URL`/`RECIPE_WORKER_SECRET` from the environment; pass
   * `null` to force dispatch-off (the job stays queued).
   */
  worker?: RecipeWorkerConfig | null;
}

/**
 * Recipe + recipe-import routes. Mounted at `/api/v1` by the integration
 * layer (`app.route('/api/v1', createRecipeRoutes(db))`), so paths here are
 * `/recipes` and `/recipe-imports`.
 *
 * Every handler resolves the family from the caller's active profile; no route
 * accepts a `familyId` body or query parameter. The recipe-worker callbacks
 * (`/recipe-worker/*`) are owned by another lane and are not mounted here.
 */
export function createRecipeRoutes(
  db: Database,
  options: RecipeRoutesOptions = {},
): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  const worker =
    options.worker !== undefined ? options.worker : recipeWorkerFromEnv();

  // ─── Recipe list + detail ─────────────────────────────────────────

  routes.get('/recipes', async (c) => {
    const userId = requireUserId(c);
    return c.json(await listRecipes(db, userId));
  });

  routes.get('/recipes/:id/imports', async (c) => {
    const userId = requireUserId(c);
    return c.json(
      await listRecipeImportsForRecipe(db, userId, c.req.param('id')),
    );
  });

  routes.get('/recipes/:id', async (c) => {
    const userId = requireUserId(c);
    return c.json(await getRecipe(db, userId, c.req.param('id')));
  });

  routes.patch('/recipes/:id', async (c) => {
    const userId = requireUserId(c);
    const input = await parseJsonBody(c, updateRecipeSchema);
    return c.json(await updateRecipe(db, userId, c.req.param('id'), input));
  });

  routes.delete('/recipes/:id', async (c) => {
    const userId = requireUserId(c);
    await removeRecipe(db, userId, c.req.param('id'));
    return c.body(null, 204);
  });

  // ─── Imports ──────────────────────────────────────────────────────

  routes.get('/recipe-imports', async (c) => {
    const userId = requireUserId(c);
    return c.json(await listRecipeImports(db, userId));
  });

  routes.post('/recipe-imports', async (c) => {
    const userId = requireUserId(c);
    const input = await parseJsonBody(c, createRecipeImportSchema);
    const { result, created } = await createRecipeImport(
      db,
      userId,
      input,
      worker,
    );
    return c.json(result, created ? 201 : 200);
  });

  routes.get('/recipe-imports/:id', async (c) => {
    const userId = requireUserId(c);
    return c.json(await getRecipeImport(db, userId, c.req.param('id')));
  });

  routes.post('/recipe-imports/:id/retry', async (c) => {
    const userId = requireUserId(c);
    return c.json(
      await retryRecipeImport(db, userId, c.req.param('id'), worker),
    );
  });

  routes.post('/recipe-imports/:id/publish', async (c) => {
    const userId = requireUserId(c);
    const input = await parseJsonBody(c, publishRecipeImportSchema);
    return c.json(
      await publishRecipeImport(db, userId, c.req.param('id'), input),
    );
  });

  routes.delete('/recipe-imports/:id', async (c) => {
    const userId = requireUserId(c);
    await discardRecipeImport(db, userId, c.req.param('id'));
    return c.body(null, 204);
  });

  return routes;
}
