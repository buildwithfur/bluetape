import type { GroceryItem, SyncResponse } from '@bluetape/core/contracts';
import { plainText } from './text';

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

/** The name an ingredient line gets on the shopping list. */
export const shoppingName = (line: string): string => line.trim().slice(0, 200).trim();

/** The item still to buy for an ingredient line. Names match as they do on the server. */
export function waitingItem(items: GroceryItem[], line: string): GroceryItem | undefined {
  const name = shoppingName(line).toLowerCase();
  return items.find((item) => item.status === 'pending' && plainText(item.name).trim().toLowerCase() === name);
}
