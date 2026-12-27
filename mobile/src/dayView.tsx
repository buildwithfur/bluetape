import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

/** The people filter's "everyone" choice. */
export const EVERYONE = 'everyone';
/** And its choice for work that belongs to nobody. */
export const NOBODY = 'nobody';

interface DayView {
  /** The day on show; null follows today, past midnight too. */
  day: string | null;
  showDay: (day: string | null) => void;
  /** Whose work is on show; null until someone chooses. */
  who: string | null;
  showWho: (who: string) => void;
  /** The key of work that was just saved, while its row is lit. */
  lit: string | null;
  /** Shows saved work on its own day. */
  land: (key: string, day: string | null) => void;
  dim: () => void;
}

const DayViewContext = createContext<DayView | null>(null);

/** What the Today tab shows. Held above the tabs because saving a task moves it. */
export function DayViewProvider({ children }: { children: ReactNode }) {
  const [day, setDay] = useState<string | null>(null);
  const [who, setWho] = useState<string | null>(null);
  const [lit, setLit] = useState<string | null>(null);

  const value = useMemo<DayView>(
    () => ({
      day,
      showDay: (next) => {
        setDay(next);
        setLit(null);
      },
      who,
      showWho: setWho,
      lit,
      land: (key, next) => {
        setDay(next);
        setLit(key);
      },
      dim: () => setLit(null),
    }),
    [day, who, lit],
  );
  return <DayViewContext.Provider value={value}>{children}</DayViewContext.Provider>;
}

export function useDayView(): DayView {
  const view = useContext(DayViewContext);
  if (!view) throw new Error('useDayView needs a DayViewProvider above it');
  return view;
}
