import * as SecureStore from 'expo-secure-store';

const TIMEOUT_MS = 10_000;

function withTimeout<T>(promise: Promise<T>, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), TIMEOUT_MS);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

/**
 * Clerk token cache backed by SecureStore.
 *
 * SecureStore can block on a locked/unavailable keychain. A bounded read keeps
 * ClerkProvider initialization from hanging forever; a cache miss simply means
 * the user signs in again.
 */
export const tokenCache = {
  async getToken(key: string): Promise<string | null> {
    return withTimeout(SecureStore.getItemAsync(key), null);
  },
  async saveToken(key: string, token: string): Promise<void> {
    await withTimeout(SecureStore.setItemAsync(key, token), undefined);
  },
  async clearToken(key: string): Promise<void> {
    await withTimeout(SecureStore.deleteItemAsync(key), undefined);
  },
};
