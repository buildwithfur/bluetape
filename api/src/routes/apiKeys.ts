import { Hono } from 'hono';
import { createApiKeySchema } from '@bluetape/core/contracts';
import type { Database } from '../db/client.js';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import { parseJsonBody } from '../lib/validate.js';
import {
  createApiKey,
  listApiKeys,
  revokeApiKey,
} from '../services/apiKeys.js';

/**
 * Owner-only key management, mounted at `/api/v1`. The key's family always
 * comes from the authorized URL (create) or the stored key (revoke); a
 * `familyId` in the body is never read.
 */
export function createApiKeyRoutes(db: Database): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/families/:id/api-keys', async (c) => {
    const userId = requireUserId(c);
    return c.json(await listApiKeys(db, c.req.param('id'), userId));
  });

  routes.post('/families/:id/api-keys', async (c) => {
    const userId = requireUserId(c);
    const input = await parseJsonBody(c, createApiKeySchema);
    return c.json(
      await createApiKey(db, c.req.param('id'), userId, input.label),
      201,
    );
  });

  routes.delete('/api-keys/:keyId', async (c) => {
    const userId = requireUserId(c);
    return c.json(await revokeApiKey(db, c.req.param('keyId'), userId));
  });

  return routes;
}
