import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

interface RecipeLanding {
  /** The recipe that was just saved, while its card is lit. */
  lit: string | null;
  land: (recipeId: string) => void;
  dim: () => void;
}

const RecipeLandingContext = createContext<RecipeLanding | null>(null);

/** Carries a saved import from its review screen to the recipe list under it. */
export function RecipeLandingProvider({ children }: { children: ReactNode }) {
  const [lit, setLit] = useState<string | null>(null);
  const value = useMemo(() => ({ lit, land: setLit, dim: () => setLit(null) }), [lit]);
  return <RecipeLandingContext.Provider value={value}>{children}</RecipeLandingContext.Provider>;
}

export function useRecipeLanding(): RecipeLanding {
  const landing = useContext(RecipeLandingContext);
  if (!landing) throw new Error('useRecipeLanding needs a RecipeLandingProvider above it');
  return landing;
}
