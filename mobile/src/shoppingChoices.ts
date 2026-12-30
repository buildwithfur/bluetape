import type { GroceryItem } from '@bluetape/core/contracts';
import { grocerySize, MAX_GROCERY_COUNT, type NewGroceryItem } from '@bluetape/core/contracts/grocery';
import type { PantryItem } from '@bluetape/core/contracts/pantry';
import { commonNameFor } from '@bluetape/core/items';
import { addUp, isWater, readIngredient, readThing } from './ingredient';
import { plainText } from './text';

/** A saved ingredient line, and how it reads on the page when that is in another language. */
export interface SavedLine {
  text: string;
  locale: string | null;
  shown?: string;
}

/** One thing that dishes need. */
export interface Choice {
  key: string;
  /** For the reader. */
  name: string;
  amount: string | null;
  /** `listed` is on the shopping list, `home` is in the pantry. */
  place: 'buy' | 'home' | 'listed';
  item: NewGroceryItem;
}

const same = (a: string | null, b: string | null) =>
  a?.replace(/\s/g, '').toLowerCase() === b?.replace(/\s/g, '').toLowerCase();

/** "6" is how many to buy. "400 g" is the size of one. */
function toBuy(name: string, amount: string | null): NewGroceryItem {
  if (amount === null) return { name };
  if (!/^\d+$/.test(amount)) return { name, size: amount.slice(0, 200) };
  return { name, count: Math.min(MAX_GROCERY_COUNT, Math.max(1, Number(amount))) };
}

/** What dishes need, each thing once, without water. */
export function shoppingChoices(
  lines: SavedLine[],
  { items, pantry, reader }: { items: GroceryItem[]; pantry: PantryItem[]; reader: string },
): Choice[] {
  const things = new Map<string, { line: SavedLine; name: string; amounts: string[] }>();
  for (const line of lines) {
    const text = line.text.trim();
    if (!text || isWater(readIngredient(plainText(text)).name)) continue;
    const { key, name, amount } = readThing(text);
    const known = things.get(key);
    if (!known) things.set(key, { line, name, amounts: amount ? [amount] : [] });
    else if (amount) known.amounts.push(amount);
  }

  const home = new Set(pantry.map(({ id }) => id));
  const waiting = items
    .filter(({ status }) => status === 'pending')
    .map((item) => {
      const { key, amount } = readThing(item.name);
      return { key, size: grocerySize(item) ?? amount };
    });

  return [...things].map(([key, { line, name, amounts }]) => {
    const amount = addUp(amounts);
    const item = toBuy(name.slice(0, 200), amount);
    // 200 g on the list doesn't cover the 600 g that these dishes need.
    const listed = waiting.some(
      (other) =>
        other.key === key &&
        (home.has(key) || !item.size || other.size === null || same(other.size, item.size)),
    );
    return {
      key,
      name:
        commonNameFor(name, line.locale, reader) ??
        plainText(line.shown && line.shown !== line.text ? readIngredient(line.shown).name : name),
      amount,
      place: listed ? 'listed' : home.has(key) ? 'home' : 'buy',
      item,
    };
  });
}
