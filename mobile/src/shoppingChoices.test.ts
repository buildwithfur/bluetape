import { STARTER_PANTRY } from '@bluetape/core/contracts/pantry';
import type { GroceryItem } from '@bluetape/core/contracts';
import { describe, expect, it } from 'vitest';
import { shoppingChoices } from './shoppingChoices';

const waiting = (name: string, quantity: string | null = null) =>
  ({ id: name, name, quantity, count: 1, status: 'pending' }) as GroceryItem;
const choose = (texts: string[], items: GroceryItem[] = [], reader = 'en') =>
  shoppingChoices(
    texts.map((text) => ({ text, locale: 'en' })),
    { items, pantry: [...STARTER_PANTRY], reader },
  );
const placed = (texts: string[], items?: GroceryItem[]) =>
  Object.fromEntries(choose(texts, items).map(({ name, place }) => [name, place]));

describe('shoppingChoices', () => {
  it('sorts a real recipe', () => {
    const choices = choose([
      '400g Hong Kong Baby Kailan',
      '4 cloves of garlic, chopped',
      '1/2 tsp salt',
      '1 tsp sugar',
      '1/8 tsp sesame seed oil',
      '1/2 tsp light soy sauce',
      '2 tbsp oyster sauce',
      '1/8 tsp pepper',
      '1/2 tablespoon of cooking oil (optional, for glossy vegetables)',
      'about one and a half tablespoon of cooking oil (for frying garlic)',
      'a bit of water',
    ]);
    const names = (place: string) =>
      choices.filter((choice) => choice.place === place).map(({ name }) => name);
    expect(names('buy')).toEqual([
      'Hong Kong Baby Kailan',
      'Garlic',
      'Sesame seed oil',
      'Oyster sauce',
    ]);
    expect(names('home')).toEqual(['Salt', 'Sugar', 'Light soy sauce', 'Pepper', 'Cooking oil']);
  });

  it('adds up the same thing from several dishes', () => {
    expect(choose(['4 cloves garlic', '3 cloves of garlic, sliced', '2 eggs', '4 eggs'])).toMatchObject([
      { name: 'Garlic', amount: '7 cloves', item: { name: 'Garlic', size: '7 cloves' } },
      { name: 'Eggs', amount: '6', item: { name: 'Eggs', count: 6 } },
    ]);
  });

  it('sees what is on the list, also as a line from an older version', () => {
    expect(placed(['6 eggs', '400 ml coconut milk'], [waiting('Eggs'), waiting('400 ml coconut milk')])).toEqual({
      Eggs: 'listed',
      'Coconut milk': 'listed',
    });
  });

  it('asks for more than a smaller amount that is on the list', () => {
    expect(placed(['600 g fish fillet'], [waiting('Fish fillet', '200 g')])).toEqual({ 'Fish fillet': 'buy' });
  });

  it('shows a staple that ran out as on the list', () => {
    expect(placed(['1 tsp salt'], [waiting('Garam')])).toEqual({ Salt: 'listed' });
  });

  it('names things for the reader, and saves them as written', () => {
    expect(choose(['400 ml coconut milk'], [], 'id')).toMatchObject([
      { name: 'Santan', item: { name: 'Coconut milk' } },
    ]);
    const [spice] = shoppingChoices(
      [{ text: '1 tbsp Grandma’s spice', locale: 'en', shown: '1 sdm bumbu Nenek' }],
      { items: [], pantry: [], reader: 'id' },
    );
    expect(spice).toMatchObject({ name: 'Bumbu Nenek', item: { name: 'Grandma’s spice' } });
  });
});
