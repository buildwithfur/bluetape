import { Hono } from 'hono';
import {
  acceptInviteSchema,
  createFamilySchema,
  renameFamilySchema,
} from '@bluetape/core/contracts';
import type { Database } from '../db/client.js';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import { parseJsonBody } from '../lib/validate.js';
import {
  acceptInvite,
  createFamily,
  getByInviteToken,
  getFamily,
  getFamilyContents,
  leaveFamily,
  listMine,
  regenerateInviteToken,
  removeFamily,
  renameFamily,
  setCurrentFamily,
} from '../services/families.js';
import type { PhotoStorage } from '../services/files.js';

/** Authenticated family routes, mounted at `/api/v1/families`. */
export function createFamilyRoutes(db: Database, storage?: PhotoStorage): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/', async (c) => {
    const userId = requireUserId(c);
    return c.json(await listMine(db, userId));
  });

  routes.post('/', async (c) => {
    const userId = requireUserId(c);
    const input = await parseJsonBody(c, createFamilySchema);
    return c.json(await createFamily(db, userId, input), 201);
  });

  routes.get('/:id', async (c) => {
    const userId = requireUserId(c);
    return c.json(await getFamily(db, c.req.param('id'), userId));
  });

  routes.get('/:id/contents', async (c) =>
    c.json(await getFamilyContents(db, c.req.param('id'), requireUserId(c))),
  );

  routes.patch('/:id', async (c) => {
    const userId = requireUserId(c);
    const input = await parseJsonBody(c, renameFamilySchema);
    return c.json(await renameFamily(db, c.req.param('id'), userId, input));
  });

  routes.delete('/:id', async (c) => {
    const userId = requireUserId(c);
    await removeFamily(db, storage, c.req.param('id'), userId);
    return c.body(null, 204);
  });

  routes.post('/:id/current', async (c) => {
    const userId = requireUserId(c);
    return c.json(await setCurrentFamily(db, c.req.param('id'), userId));
  });

  routes.post('/:id/invite-token', async (c) => {
    const userId = requireUserId(c);
    return c.json(
      await regenerateInviteToken(db, c.req.param('id'), userId),
    );
  });

  routes.post('/:id/leave', async (c) => {
    const userId = requireUserId(c);
    await leaveFamily(db, c.req.param('id'), userId);
    return c.body(null, 204);
  });

  return routes;
}

/** `POST /api/v1/invites/:token/accept` (authenticated). */
export function createInviteRoutes(db: Database): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.post('/:token/accept', async (c) => {
    const userId = requireUserId(c);
    const input = await parseJsonBody(c, acceptInviteSchema);
    return c.json(await acceptInvite(db, userId, c.req.param('token'), input));
  });

  return routes;
}

/**
 * `GET /api/v1/invites/:token` is deliberately public: it is a bearer-capability
 * lookup that exposes only the household name and whether the caller (when
 * authenticated elsewhere) is already a member. It is mounted before the auth
 * middleware in `app.ts`.
 */
export function createInviteLookupRoutes(db: Database): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/:token', async (c) => {
    return c.json(await getByInviteToken(db, c.req.param('token')));
  });

  return routes;
}
