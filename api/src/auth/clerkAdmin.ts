import { createClerkClient } from '@clerk/backend';

/**
 * Deletes the Clerk identity. Injected into the account route so tests can
 * supply a fake and no test ever calls Clerk.
 */
export type DeleteClerkUser = (userId: string) => Promise<void>;

export interface ClerkAdminOptions {
  secretKey?: string;
}

export interface ClerkAdmin {
  deleteClerkUser: DeleteClerkUser;
}

/**
 * Clerk Backend API adapter for account deletion.
 *
 * Returns `undefined` when no secret key is configured so the app still boots
 * and `/health` stays up; the account route then fails closed with 503.
 */
export function createClerkAdmin(
  options: ClerkAdminOptions,
): ClerkAdmin | undefined {
  if (!options.secretKey) {
    return undefined;
  }

  const clerk = createClerkClient({ secretKey: options.secretKey });

  return {
    async deleteClerkUser(userId) {
      await clerk.users.deleteUser(userId);
    },
  };
}
