import { createClerkClient } from '@clerk/backend';
import { AppError } from '../lib/errors.js';
import type { AuthProvider } from './provider.js';

export interface ClerkAuthOptions {
  secretKey?: string;
  publishableKey?: string;
}

/**
 * Clerk backend adapter for `@clerk/backend` v3.
 *
 * `clerkClient.authenticateRequest(request, { acceptsToken: 'session_token' })`
 * reads the session token from either the `Authorization: Bearer <jwt>` header
 * (mobile / API consumers) or the web session cookies. That covers both clients
 * with one code path, so no manual JWT parsing is needed.
 *
 * Missing configuration is a provider-level 503 rather than a boot failure so a
 * deployment can still serve `/health` while secrets are being rolled out.
 * Invalid or expired credentials return `null` and become a 401.
 */
export function createClerkAuthProvider(
  options: ClerkAuthOptions,
): AuthProvider {
  if (!options.secretKey || !options.publishableKey) {
    return {
      async authenticate() {
        throw new AppError(
          503,
          'auth_not_configured',
          'Clerk authentication is not configured',
        );
      },
    };
  }

  const clerk = createClerkClient({
    secretKey: options.secretKey,
    publishableKey: options.publishableKey,
  });

  return {
    async authenticate(c) {
      try {
        const state = await clerk.authenticateRequest(c.req.raw, {
          acceptsToken: 'session_token',
        });

        if (!state.isAuthenticated) {
          return null;
        }

        const auth = state.toAuth();
        if (!auth.userId) {
          return null;
        }

        return {
          userId: auth.userId,
          sessionId: auth.sessionId ?? undefined,
        };
      } catch {
        // Clerk throws for malformed/expired tokens and unreachable JWKS.
        // Never turn an auth failure into an authenticated request.
        return null;
      }
    },
  };
}
