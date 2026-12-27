import { Hono } from 'hono';
import type { DeleteClerkUser } from '../auth/clerkAdmin.js';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import type { Database } from '../db/client.js';
import { AppError } from '../lib/errors.js';
import { deleteUserAccount, listOwnedFamilies } from '../services/users.js';

export interface AccountRoutesOptions {
  /** Clerk Backend API delete; omitted when Clerk admin is not configured. */
  deleteClerkUser?: DeleteClerkUser;
}

/**
 * In-app account deletion. Mounted at `/api/v1/account` **after** the Clerk
 * session middleware because the caller must be authenticated as the account
 * being deleted.
 *
 * Order matters: Clerk is the identity source of truth, so the Clerk user is
 * deleted first. If that call fails the local database is left untouched and
 * the request returns 502, which keeps the account usable on retry. Only then
 * is the local footprint removed in one transaction (API keys revoked,
 * memberships/profile deleted, `users` row deleted so content `created_by`
 * FKs become NULL = anonymized).
 *
 * Family-owned content is deliberately preserved: notes, tasks, recipes and
 * the R2 photos behind them belong to the household and stay after a member
 * leaves, attributed to "Former member". Owners must transfer ownership or
 * delete the family first (409).
 */
export function createAccountRoutes(
  db: Database,
  { deleteClerkUser }: AccountRoutesOptions = {},
): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.delete('/', async (c) => {
    const userId = requireUserId(c);

    const owned = await listOwnedFamilies(db, userId);
    if (owned.length > 0) {
      throw new AppError(
        409,
        'conflict',
        'You own a family. Transfer ownership to another member or delete the family before deleting your account.',
        { familyIds: owned.map((family) => family.id) },
      );
    }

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

    await deleteUserAccount(db, userId);
    return c.body(null, 204);
  });

  return routes;
}
