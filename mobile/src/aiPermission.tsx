import { useRouter } from 'expo-router';
import { createContext, useContext, useMemo, useRef, type ReactNode } from 'react';
import { useSync } from './api';

interface AiPermission {
  /** Runs `action` now if the person allows AI, or once they do. "Not now" drops it. */
  withAi: (action: () => void) => void;
  /** Runs what was waiting for the answer. */
  allowed: () => void;
}

const AiPermissionContext = createContext<AiPermission | null>(null);

/** Asks before a person's text first goes to AI. */
export function AiPermissionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const allows = useSync().data?.profile.aiConsent === true;
  const waiting = useRef<(() => void) | null>(null);
  const value = useMemo<AiPermission>(
    () => ({
      withAi: (action) => {
        if (allows) return action();
        waiting.current = action;
        router.push('/ai');
      },
      allowed: () => {
        waiting.current?.();
        waiting.current = null;
      },
    }),
    [allows, router],
  );
  return <AiPermissionContext.Provider value={value}>{children}</AiPermissionContext.Provider>;
}

export function useAiPermission(): AiPermission {
  const permission = useContext(AiPermissionContext);
  if (!permission) throw new Error('useAiPermission needs an AiPermissionProvider above it');
  return permission;
}
