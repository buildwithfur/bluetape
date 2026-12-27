import { Hono } from 'hono';
import type { DeleteClerkUser } from '../auth/clerkAdmin.js';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import type { Database } from '../db/client.js';
import { AppError } from '../lib/errors.js';
import type { R2Storage } from '../storage/r2.js';
import { deleteUserAccount, previewAccountDeletion } from '../services/users.js';

export interface AccountRoutesOptions {
  /** Clerk Backend API delete; omitted when Clerk admin is not configured. */
  deleteClerkUser?: DeleteClerkUser;
  /** Holds the photos of families deleted with their only member. */
  fileStorage?: R2Storage;
}

/**
 * In-app account deletion. Mounted at `/api/v1/account` **after** the Clerk
 * session middleware because the caller must be authenticated as the account
 * being deleted.
 *
 * Order matters: Clerk is the identity source of truth, so the Clerk user is
 * deleted first. If that call fails the local database is left untouched and
 * the request returns 502, which keeps the account usable on retry. Only then
 * is the local footprint removed; see `deleteUserAccount`.
 *
 * Content in a family that others belong to stays with that family, attributed
 * to "Former member". A family with nobody else in it goes with the account.
 */
export function createAccountRoutes(
  db: Database,
  { deleteClerkUser, fileStorage }: AccountRoutesOptions = {},
): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/deletion', async (c) =>
    c.json(await previewAccountDeletion(db, requireUserId(c))),
  );

  routes.delete('/', async (c) => {
    const userId = requireUserId(c);

    if (!deleteClerkUser) {
      throw new AppError(
        503,
        'auth_not_configured',
        'Clerk account administration is not configured',
      );
    }

    try {
      await deleteClerkUser(userId);
    } catch (error) {
      console.error(
        JSON.stringify({
          level: 'error',
          msg: 'account_delete_clerk_failed',
          userId,
          message: error instanceof Error ? error.message : String(error),
        }),
      );
      throw new AppError(
        502,
        'internal_error',
        'Could not delete the Clerk account; no local data was changed',
      );
    }

    await deleteUserAccount(db, fileStorage, userId);
    return c.body(null, 204);
  });

  return routes;
}
