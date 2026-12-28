import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

const UNDO_MS = 5000;

interface Undoable {
  names: string[];
  timer: ReturnType<typeof setTimeout>;
  undone: Promise<boolean>;
  finish: (undone: boolean) => void;
}

let current: Undoable | null = null;
let working: Promise<unknown> = Promise.resolve();
const listeners = new Set<() => void>();

function show(next: Undoable | null) {
  current = next;
  listeners.forEach((listener) => listener());
}

function begin(): Omit<Undoable, 'names' | 'timer'> {
  let settle: (undone: boolean) => void = () => undefined;
  const undone = new Promise<boolean>((resolve) => {
    settle = resolve;
  });
  return {
    undone,
    finish: (value) => {
      clearTimeout(current?.timer);
      show(null);
      settle(value);
    },
  };
}

/**
 * Runs `work` once the time to undo it is over. Gives false when it was undone.
 * What starts while something can still be undone joins it: one Undo brings all of it back, and
 * the time starts again.
 */
export function runUnlessUndone(name: string, work: () => Promise<void>): Promise<boolean> {
  const { undone, finish } = current ?? begin();
  clearTimeout(current?.timer);
  const timer = setTimeout(() => finish(false), UNDO_MS);
  show({ names: [...(current?.names ?? []), name], timer, undone, finish });
  const result = undone.then(async (value) => {
    if (value) return false;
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

const NOTHING: string[] = [];

/** What can be undone now, by name. */
export const useUndoable = () => useSyncExternalStore(listen, () => current)?.names ?? NOTHING;
