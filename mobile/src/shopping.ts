import type { GroceryItem } from '@bluetape/core/contracts';
import { plainText } from './text';

/** Things to buy first, newest at the top, then what was bought today. */
export function inListOrder(items: GroceryItem[]): GroceryItem[] {
  return [...items].sort(
    (a, b) =>
      Number(a.status === 'bought') - Number(b.status === 'bought') || b.createdAt - a.createdAt,
  );
}

/** The amount as a number, read the way the server reads an old text amount. */
export function countOf(item: Pick<GroceryItem, 'count' | 'quantity'>): number {
  return Math.max(1, item.count ?? (Number.parseInt(item.quantity ?? '', 10) || 1));
}

/** How much to buy. Items from the previous app may carry it as text, such as "2 kg". */
export function quantityOf(item: GroceryItem): string {
  return item.count === null && item.quantity ? item.quantity : String(item.count ?? 1);
}

/** The name an ingredient line gets on the shopping list. */
export const shoppingName = (line: string): string => line.trim().slice(0, 200).trim();

/** The item still to buy for an ingredient line. Names match as they do on the server. */
export function waitingItem(items: GroceryItem[], line: string): GroceryItem | undefined {
  const name = shoppingName(line).toLowerCase();
  return items.find((item) => item.status === 'pending' && plainText(item.name).trim().toLowerCase() === name);
}
