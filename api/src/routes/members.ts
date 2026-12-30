import { Hono } from 'hono';
import {
  addPersonSchema,
  createLoginSchema,
  mergePersonSchema,
  personInviteSchema,
  renamePersonSchema,
  resetPasswordSchema,
  setMemberRoleSchema,
} from '@bluetape/core/contracts';
import type { ClerkLogins } from '../auth/clerkAdmin.js';
import type { Database } from '../db/client.js';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import { AppError } from '../lib/errors.js';
import { parseJsonBody } from '../lib/validate.js';
import {
  listMembers,
  removeMember,
  setMemberRole,
} from '../services/families.js';
import { createLogin, resetPassword } from '../services/logins.js';
import {
  addPerson,
  invitePerson,
  mergePerson,
  renamePerson,
  settleMember,
} from '../services/people.js';

/** Member management, mounted at `/api/v1/families`. */
export function createMemberRoutes(db: Database, clerk?: ClerkLogins): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  const requireClerk = () => {
    if (clerk) return clerk;
    throw new AppError(
      503,
      'auth_not_configured',
      'Clerk account administration is not configured',
    );
  };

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

  routes.post('/:id/people', async (c) => {
    const callerUserId = requireUserId(c);
    const input = await parseJsonBody(c, addPersonSchema);
    return c.json(await addPerson(db, c.req.param('id'), callerUserId, input), 201);
  });

  routes.patch('/:id/people/:userId', async (c) => {
    const callerUserId = requireUserId(c);
    const { displayName } = await parseJsonBody(c, renamePersonSchema);
    const { id, userId } = c.req.param();
    return c.json(await renamePerson(db, id, callerUserId, userId, displayName));
  });

  routes.post('/:id/people/:userId/invite', async (c) => {
    const callerUserId = requireUserId(c);
    const { replace } = await parseJsonBody(c, personInviteSchema);
    const { id, userId } = c.req.param();
    return c.json(await invitePerson(db, id, callerUserId, userId, replace), 201);
  });

  routes.post('/:id/members/:userId/merge', async (c) => {
    const callerUserId = requireUserId(c);
    const { waitingUserId } = await parseJsonBody(c, mergePersonSchema);
    const { id, userId } = c.req.param();
    return c.json(await mergePerson(db, id, callerUserId, userId, waitingUserId));
  });

  routes.post('/:id/members/:userId/settle', async (c) => {
    const { id, userId } = c.req.param();
    return c.json(await settleMember(db, id, requireUserId(c), userId));
  });

  routes.post('/:id/logins', async (c) => {
    const callerUserId = requireUserId(c);
    const input = await parseJsonBody(c, createLoginSchema);
    return c.json(
      await createLogin(db, requireClerk(), c.req.param('id'), callerUserId, input),
      201,
    );
  });

  routes.post('/:id/members/:userId/password', async (c) => {
    const callerUserId = requireUserId(c);
    const { password } = await parseJsonBody(c, resetPasswordSchema);
    await resetPassword(
      db,
      requireClerk(),
      c.req.param('id'),
      callerUserId,
      c.req.param('userId'),
      password,
    );
    return c.body(null, 204);
  });

  return routes;
}
