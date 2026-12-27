import { Hono } from 'hono';
import { setMemberRoleSchema } from '@bluetape/core/contracts';
import type { Database } from '../db/client.js';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import { parseJsonBody } from '../lib/validate.js';
import {
  listMembers,
  removeMember,
  setMemberRole,
} from '../services/families.js';

/** Member management, mounted at `/api/v1/families`. */
export function createMemberRoutes(db: Database): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/:id/members', async (c) => {
    const userId = requireUserId(c);
    return c.json(await listMembers(db, c.req.param('id'), userId));
  });

  routes.patch('/:id/members/:userId', async (c) => {
    const callerUserId = requireUserId(c);
    const input = await parseJsonBody(c, setMemberRoleSchema);
    return c.json(
      await setMemberRole(
        db,
        c.req.param('id'),
        callerUserId,
        c.req.param('userId'),
        input.role,
      ),
    );
  });

  routes.delete('/:id/members/:userId', async (c) => {
    const callerUserId = requireUserId(c);
    await removeMember(
      db,
      c.req.param('id'),
      callerUserId,
      c.req.param('userId'),
    );
    return c.body(null, 204);
  });

  return routes;
}
