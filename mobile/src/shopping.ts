import type { GroceryItem, SyncResponse } from '@bluetape/core/contracts';

/** Things to buy first, newest at the top, then what was bought today. */
export function inListOrder(items: GroceryItem[]): GroceryItem[] {
  return [...items].sort(
    (a, b) =>
      Number(a.status === 'bought') - Number(b.status === 'bought') || b.createdAt - a.createdAt,
  );
}

/** Anyone can delete what is bought. The server has the same rule. */
export const mayDelete = (
  item: Pick<GroceryItem, 'status' | 'addedBy'>,
  { role, profile }: Pick<SyncResponse, 'role' | 'profile'>,
): boolean => item.status === 'bought' || role !== 'user' || item.addedBy === profile.userId;
