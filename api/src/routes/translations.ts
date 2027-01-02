import { Hono } from 'hono';
import {
  translationActivityQuerySchema,
  translationReadRequestSchema,
  translationRequestSchema,
} from '@bluetape/core/contracts/translations';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import type { Database } from '../db/client.js';
import { parseJsonBody, parseQuery } from '../lib/validate.js';
import {
  getTranslationActivity,
  readTranslations,
  requestTranslations,
  type TranslationServiceDeps,
} from '../services/translations.js';

/**
 * User-content translation routes, mounted at `/translations`.
 *
 * The caller's active family and profile locale are derived server-side; the
 * body only carries bounded field references. `request` is the only route that
 * can create work; it honors the `autoTranslateEnabled` gate unless the person
 * asked for the language themselves.
 */
export function createTranslationRoutes(
  db: Database,
  deps: TranslationServiceDeps = {},
): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.post('/read', async (c) => {
    const userId = requireUserId(c);
    const input = await parseJsonBody(c, translationReadRequestSchema);
    return c.json(await readTranslations(db, userId, input));
  });

  routes.post('/request', async (c) => {
    const userId = requireUserId(c);
    const input = await parseJsonBody(c, translationRequestSchema);
    return c.json(await requestTranslations(db, userId, input, deps));
  });

  routes.get('/activity', async (c) => {
    const userId = requireUserId(c);
    const query = parseQuery(c, translationActivityQuerySchema);
    return c.json(
      await getTranslationActivity(db, userId, query.targetLocale),
    );
  });

  return routes;
}
