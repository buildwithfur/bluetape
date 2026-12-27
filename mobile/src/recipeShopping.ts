import { useState } from 'react';
import { useAddLinesToShopping, useRemoveGroceryItem, useShopping, useSync } from './api';
import { waitingItem } from './shopping';

/** Whether an ingredient is on the shopping list. `fixed` is on it, but not yours to take off. */
export type LineState = 'off' | 'on' | 'fixed';

/** Puts a recipe's saved ingredient lines on the shopping list, and takes them off. */
export function useRecipeShopping(lines: string[]) {
  const shopping = useShopping();
  const sync = useSync();
  const add = useAddLinesToShopping();
  const remove = useRemoveGroceryItem();
  // Lines on their way to the server already show their new state.
  const [moving, setMoving] = useState<Array<{ index: number; on: boolean }>>([]);
  const [addingAll, setAddingAll] = useState(false);
  const [failed, setFailed] = useState(false);

  const itemOf = (index: number) => waitingItem(shopping.data ?? [], lines[index]!);
  const missing = lines.filter((_, index) => !itemOf(index));

  const run = async (work: () => Promise<unknown>) => {
    setFailed(false);
    try {
      await work();
    } catch {
      setFailed(true);
    }
  };

  return {
    failed,
    addingAll,
    allOn: shopping.data !== undefined && missing.length === 0,
    stateOf: (index: number): LineState => {
      const item = itemOf(index);
      const move = moving.find((other) => other.index === index);
      if (move) return move.on ? 'on' : 'off';
      if (!item) return 'off';
      const mine = item.addedBy === sync.data?.profile.userId;
      return mine || sync.data?.role !== 'user' ? 'on' : 'fixed';
    },
    toggle: async (index: number) => {
      if (moving.some((other) => other.index === index)) return;
      const item = itemOf(index);
      setMoving((moves) => [...moves, { index, on: !item }]);
      await run(() => (item ? remove.mutateAsync(item.id) : add.mutateAsync([lines[index]!])));
      setMoving((moves) => moves.filter((other) => other.index !== index));
    },
    addAll: async () => {
      setAddingAll(true);
      await run(() => add.mutateAsync(missing));
      setAddingAll(false);
    },
  };
}
