import { commonItem, commonItemNamed } from '@bluetape/core/items';
import { describe, expect, it } from 'vitest';
import { EXCEPT, itemIcon } from './itemIcon';

const icon = (name: string) => itemIcon(commonItemNamed(name));

describe('item icons', () => {
  it('are the item’s own, or its category’s', () => {
    expect(icon('Coconut milk')).toBe('coconut-milk');
    expect(icon('Salmon')).toBe('fish');
    expect(icon('Minced beef')).toBe('beef');
    expect(icon('Tea bags')).toBe('drinks');
    expect(icon('Bleach')).toBe('cleaning');
    expect(icon('Batteries')).toBe('other');
  });

  it('name only items that exist', () => {
    for (const id of Object.values(EXCEPT).flat()) expect(commonItem(id)?.id).toBe(id);
  });
});
