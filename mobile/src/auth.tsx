import { useAuth, useClerk } from '@clerk/expo';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, type ReactNode } from 'react';
import { setApiTokenGetter } from './api';
import { forgetPhone, stay } from './phone';

/** Bridges Clerk's hook-only `getToken` into the non-React API client. */
export function ApiTokenBridge() {
  const { getToken } = useAuth();

  useEffect(() => {
    setApiTokenGetter(() => getToken());
    return () => setApiTokenGetter(null);
  }, [getToken]);

  return null;
}

/** Sign-out clears this phone's alarms, SecureStore's Clerk cache and the family-scoped query cache. */
export function useSignOut(): () => Promise<void> {
  const { signOut } = useClerk();
  const queryClient = useQueryClient();

  return async () => {
    queryClient.clear();
    await forgetPhone().catch(() => undefined);
    try {
      await signOut();
    } catch (error) {
      stay();
      throw error;
    }
  };
}

/** Renders children only when Clerk reports an active session. */
export function SignedInGate({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn } = useAuth();
  if (!isLoaded) return null;
  if (!isSignedIn) return null;
  return <>{children}</>;
}
