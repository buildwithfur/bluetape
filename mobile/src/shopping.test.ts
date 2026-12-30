import { describe, expect, it } from 'vitest';
import type { GroceryItem } from '@bluetape/core/contracts';
import { inListOrder } from './shopping';

const item = (values: Partial<GroceryItem>) =>
  ({ id: 'i', status: 'pending', count: 1, quantity: null, createdAt: 0, ...values }) as GroceryItem;

describe('shopping list', () => {
  it('puts the newest thing to buy first and bought things last', () => {
    const items = [
      item({ id: 'milk', status: 'bought', createdAt: 9 }),
      item({ id: 'eggs', createdAt: 1 }),
      item({ id: 'soap', createdAt: 5 }),
    ];
    expect(inListOrder(items).map((row) => row.id)).toEqual(['soap', 'eggs', 'milk']);
  });
});
