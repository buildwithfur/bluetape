import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

const UNDO_MS = 5000;

interface Undoable {
  name: string;
  finish: (undone: boolean) => void;
}

let current: Undoable | null = null;
let working: Promise<unknown> = Promise.resolve();
const listeners = new Set<() => void>();

function show(next: Undoable | null) {
  current = next;
  listeners.forEach((listener) => listener());
}

/**
 * Runs `work` once the time to undo it is over. Gives false when it was undone.
 * One thing can be undone at a time: the next one settles the one before.
 */
export function runUnlessUndone(name: string, work: () => Promise<void>): Promise<boolean> {
  current?.finish(false);
  const result = new Promise<boolean>((resolve) => {
    const entry: Undoable = {
      name,
      finish: (undone) => {
        clearTimeout(timer);
        if (current === entry) show(null);
        resolve(undone);
      },
    };
    const timer = setTimeout(() => entry.finish(false), UNDO_MS);
    show(entry);
  }).then(async (undone) => {
    if (undone) return false;
    await work();
    return true;
  });
  working = Promise.all([working, result.catch(() => undefined)]);
  return result;
}

/** Ends the time to undo, and waits until the work is done. */
export async function settleUndo(): Promise<void> {
  current?.finish(false);
  await working;
}

export const undo = () => current?.finish(true);

// The app may be closed for good from here.
AppState.addEventListener('change', (state) => {
  if (state === 'background') current?.finish(false);
});

function listen(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** What can be undone now, by name. */
export const useUndoable = () => useSyncExternalStore(listen, () => current)?.name ?? null;
