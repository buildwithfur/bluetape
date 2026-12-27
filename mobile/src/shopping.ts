import type { GroceryItem } from '@bluetape/core/contracts';

/** Things to buy first, newest at the top, then what was bought today. */
export function inListOrder(items: GroceryItem[]): GroceryItem[] {
  return [...items].sort(
    (a, b) =>
      Number(a.status === 'bought') - Number(b.status === 'bought') || b.createdAt - a.createdAt,
  );
}

/** How much to buy. Items from the previous app may carry it as text, such as "2 kg". */
export function quantityOf(item: GroceryItem): string {
  return item.count === null && item.quantity ? item.quantity : String(item.count ?? 1);
}
