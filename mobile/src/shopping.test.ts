import { describe, expect, it } from 'vitest';
import type { GroceryItem } from '@bluetape/core/contracts';
import { countOf, inListOrder, quantityOf, waitingItem } from './shopping';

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

  it('finds an ingredient that is still to buy, whatever its capitals', () => {
    const eggs = item({ id: 'eggs', name: 'Eggs, 6' });
    const milk = item({ id: 'milk', name: 'Milk', status: 'bought' });
    expect(waitingItem([eggs, milk], ' eggs, 6 ')?.id).toBe('eggs');
    expect(waitingItem([eggs, milk], 'Milk')).toBeUndefined();
  });

  it('shows the count, or the older text quantity', () => {
    expect(quantityOf(item({ count: 6 }))).toBe('6');
    expect(quantityOf(item({ count: null }))).toBe('1');
    expect(quantityOf(item({ count: null, quantity: '2 kg' }))).toBe('2 kg');
  });

  it('counts from the older text quantity', () => {
    expect(countOf(item({ count: null, quantity: '2 kg' }))).toBe(2);
    expect(countOf(item({ count: null, quantity: 'some' }))).toBe(1);
  });
});
