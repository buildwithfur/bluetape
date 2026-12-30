import { AI_CONSENT, talkConsent } from '@bluetape/core/contracts';
import { useRouter } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useSync } from './api';

interface AiPermission {
  /** Runs `action` now if the person allows AI, or once they do. "Not now" drops it. */
  withAi: (action: () => void) => void;
  /** The same for live talk, which sends what they say. */
  withTalk: (action: () => void) => void;
  /** Whether the person has said yes or no to the screen as it is now. Null until that is known. */
  answered: boolean | null;
  /** The answer on the permission screen. A yes runs what was waiting for it. */
  answer: (yes: boolean) => void;
}

const AiPermissionContext = createContext<AiPermission | null>(null);

/** Asks before a person's text first goes to AI. */
export function AiPermissionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const sync = useSync().data;
  const profile = sync?.profile;
  const allows = profile?.aiConsent === true;
  const allowsTalk =
    (profile?.aiConsentVersion ?? 0) >= talkConsent(sync?.features.includes('onlineListening') === true);
  const [remembered, setRemembered] = useState<boolean | null>(null);
  const waiting = useRef<(() => void) | null>(null);
  const key = profile && `bluetape.aiAnswered.${AI_CONSENT.text}.${profile.userId}`;
  useEffect(() => {
    if (!key) return undefined;
    let current = true;
    void SecureStore.getItemAsync(key)
      .catch(() => null)
      .then((saved) => current && setRemembered(saved !== null));
    return () => {
      current = false;
    };
  }, [key]);

  const value = useMemo<AiPermission>(() => {
    const once = (allowed: boolean) => (action: () => void) => {
      if (allowed) return action();
      waiting.current = action;
      router.push('/ai');
    };
    return {
      withAi: once(allows),
      withTalk: once(allowsTalk),
      answered: allows || remembered,
      answer: (yes) => {
        if (yes) waiting.current?.();
        waiting.current = null;
        setRemembered(true);
        if (key) void SecureStore.setItemAsync(key, 'true').catch(() => undefined);
      },
    };
  }, [allows, allowsTalk, key, remembered, router]);
  return <AiPermissionContext.Provider value={value}>{children}</AiPermissionContext.Provider>;
}

export function useAiPermission(): AiPermission {
  const permission = useContext(AiPermissionContext);
  if (!permission) throw new Error('useAiPermission needs an AiPermissionProvider above it');
  return permission;
}
