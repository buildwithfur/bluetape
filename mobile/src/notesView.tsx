import type { PageType } from '@bluetape/core/contracts/pages';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

interface NotesView {
  /** Which half of the Notes tab is on show. */
  tab: PageType;
  showTab: (tab: PageType) => void;
  /** The note or rule that was just added, while its row is lit. */
  lit: string | null;
  /** Shows a new note or rule at the top of its own list. */
  land: (id: string, tab: PageType) => void;
  dim: () => void;
}

const NotesViewContext = createContext<NotesView | null>(null);

/** What the Notes tab shows. Held above the tabs because adding moves it. */
export function NotesViewProvider({ children }: { children: ReactNode }) {
  const [tab, setTab] = useState<PageType>('item');
  const [lit, setLit] = useState<string | null>(null);
  const value = useMemo<NotesView>(
    () => ({
      tab,
      showTab: (next) => {
        setTab(next);
        setLit(null);
      },
      lit,
      land: (id, next) => {
        setTab(next);
        setLit(id);
      },
      dim: () => setLit(null),
    }),
    [tab, lit],
  );
  return <NotesViewContext.Provider value={value}>{children}</NotesViewContext.Provider>;
}

export function useNotesView(): NotesView {
  const view = useContext(NotesViewContext);
  if (!view) throw new Error('useNotesView needs a NotesViewProvider above it');
  return view;
}
