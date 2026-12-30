import { createClerkClient } from '@clerk/backend';
import { isClerkAPIResponseError } from '@clerk/backend/errors';
import type { LoginRefusal } from '@bluetape/core/contracts';

/**
 * Deletes the Clerk identity. Injected into the account route so tests can
 * supply a fake and no test ever calls Clerk.
 */
export type DeleteClerkUser = (userId: string) => Promise<void>;

/** Clerk will not take this username or password. */
export class LoginRefused extends Error {
  readonly reason: LoginRefusal;

  constructor(reason: LoginRefusal) {
    super(`Clerk refused the login: ${reason}`);
    this.name = 'LoginRefused';
    this.reason = reason;
  }
}

export interface NewLogin {
  /** Finds the same account again when a request is repeated. */
  key: string;
  username: string;
  password: string;
}

/** Accounts that sign in with a username and password, and have no email. */
export interface ClerkLogins {
  /** Gives back the user id. Repeating a key gives the account it made before. */
  createLogin: (login: NewLogin) => Promise<string>;
  /** Whether the account can only be reached with its username and password. */
  hasOnlyPassword: (userId: string) => Promise<boolean>;
  /** Sets a new password and signs the person out everywhere. */
  resetPassword: (userId: string, password: string) => Promise<void>;
}

export interface ClerkAdminOptions {
  secretKey?: string;
}

export interface ClerkAdmin extends ClerkLogins {
  deleteClerkUser: DeleteClerkUser;
}

/** Turns Clerk's answer about a username or password into ours. */
function refusal(error: unknown): unknown {
  if (!isClerkAPIResponseError(error)) return error;
  for (const { code, meta } of error.errors) {
    if (code === 'form_identifier_exists') return new LoginRefused('usernameTaken');
    if (code.startsWith('form_password')) return new LoginRefused('password');
    if (code.startsWith('form_username') || meta?.paramName === 'username') {
      return new LoginRefused('username');
    }
    if (meta?.paramName === 'password') return new LoginRefused('password');
  }
  return error;
}

/**
 * Clerk Backend API adapter for account deletion and username logins.
 *
 * Returns `undefined` when no secret key is configured so the app still boots
 * and `/health` stays up; the routes that need it then fail closed with 503.
 */
export function createClerkAdmin(
  options: ClerkAdminOptions,
): ClerkAdmin | undefined {
  if (!options.secretKey) {
    return undefined;
  }

  const clerk = createClerkClient({ secretKey: options.secretKey });

  const setPassword = async (userId: string, password: string) => {
    try {
      await clerk.users.updateUser(userId, { password, signOutOfOtherSessions: true });
    } catch (error) {
      throw refusal(error);
    }
  };

  return {
    async deleteClerkUser(userId) {
      await clerk.users.deleteUser(userId);
    },

    async createLogin({ key, username, password }) {
      const { data: made } = await clerk.users.getUserList({ externalId: [key] });
      if (made[0]) {
        // The form may have been changed before it was sent again.
        if (made[0].username !== username) {
          await clerk.users
            .updateUser(made[0].id, { username })
            .catch((error: unknown) => Promise.reject(refusal(error)));
        }
        await setPassword(made[0].id, password);
        return made[0].id;
      }
      try {
        const user = await clerk.users.createUser({ externalId: key, username, password });
        return user.id;
      } catch (error) {
        throw refusal(error);
      }
    },

    async hasOnlyPassword(userId) {
      const user = await clerk.users.getUser(userId);
      return (
        user.emailAddresses.length === 0 &&
        user.phoneNumbers.length === 0 &&
        user.externalAccounts.length === 0
      );
    },

    resetPassword: setPassword,
  };
}
