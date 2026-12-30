import type { AuthProvider } from '../../src/auth/provider.js';

/**
 * TEST-ONLY authentication provider. Production code must never import this
 * module; it is reachable only from `api/test/**`.
 *
 * It treats `x-test-user-id` as the authenticated principal so domain tests can
 * exercise the real middleware, routes, services, and database without Clerk.
 * Tests also use it to prove that a missing header is a 401.
 */
export const TEST_USER_HEADER = 'x-test-user-id';

export function createTestAuthProvider(): AuthProvider {
  return {
    async authenticate(c) {
      const userId = c.req.header(TEST_USER_HEADER)?.trim();
      return userId ? { userId } : null;
    },
  };
}
