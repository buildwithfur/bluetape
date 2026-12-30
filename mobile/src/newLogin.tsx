import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

/** A password just set for someone, held only until their page is left. */
interface NewLogin {
  userId: string;
  password: string;
}

const NewLoginContext = createContext<{
  login: NewLogin | null;
  show: (login: NewLogin) => void;
  forget: () => void;
} | null>(null);

export function NewLoginProvider({ children }: { children: ReactNode }) {
  const [login, setLogin] = useState<NewLogin | null>(null);
  // One function for good: the person's page runs it on leaving, and a new one would run it at once.
  const forget = useCallback(() => setLogin(null), []);
  const value = useMemo(() => ({ login, show: setLogin, forget }), [login, forget]);
  return <NewLoginContext.Provider value={value}>{children}</NewLoginContext.Provider>;
}

export function useNewLogin() {
  const value = useContext(NewLoginContext);
  if (!value) throw new Error('useNewLogin needs a NewLoginProvider above it');
  return value;
}
