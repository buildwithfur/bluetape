import type { Context, MiddlewareHandler } from 'hono';
import { AppError } from '../lib/errors.js';
import type { AuthProvider } from './provider.js';

/**
 * Hono variables available to every request. `userId` is populated only by
 * the auth middleware; routes must call `requireUserId` instead of reading it.
 */
export interface AppEnv {
  Variables: {
    requestId: string;
    userId?: string;
  };
}

/**
 * Fails closed: a provider that returns `null` (missing/invalid credentials)
 * produces a 401, never an anonymous request. Provider configuration errors
 * surface as 503 `auth_not_configured` from the provider itself.
 */
export function authMiddleware(
  provider: AuthProvider,
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const principal = await provider.authenticate(c);
    if (!principal) {
      throw new AppError(401, 'unauthorized', 'Authentication required');
    }

    c.set('userId', principal.userId);
    await next();
  };
}

/** Returns the authenticated user ID or throws 401. */
export function requireUserId(c: Context<AppEnv>): string {
  const userId = c.get('userId');
  if (!userId) {
    throw new AppError(401, 'unauthorized', 'Authentication required');
  }
  return userId;
}
