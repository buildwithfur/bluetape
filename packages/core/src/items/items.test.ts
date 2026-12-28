import { describe, expect, it } from 'vitest';
import { commonItemNamed, commonItems } from './index';

const found = (name: string) => commonItemNamed(name)?.id;

describe('common items', () => {
  it('have one id each and a name in every language', () => {
    expect(new Set(commonItems.map(({ id }) => id)).size).toBe(commonItems.length);
    for (const { names } of commonItems) {
      expect(names.en && names.id && names.my).toBeTruthy();
      expect(names.my).toMatch(/\p{Script=Myanmar}/u);
    }
  });

  it('are found by every name of their own', () => {
    for (const { id, names } of commonItems) expect(found(names.en)).toBe(id);
  });

  it('are found as people write them', () => {
    expect(found('Coconut Milk 400 ml')).toBe('coconut-milk');
    expect(found('santan')).toBe('coconut-milk');
    expect(found('2 fresh tomatoes')).toBe('tomato');
    expect(found('အုန်းနို့')).toBe('coconut-milk');
    expect(found('Eggplants')).toBe('aubergine');
    expect(found('[[recipe:r1|Eggs]]')).toBe('eggs');
    expect(found('A4 paper')).toBeUndefined();
  });

  it('are never a guess', () => {
    expect(found('almond milk')).toBeUndefined();
    expect(found('Milk chocolate')).toBeUndefined();
    expect(found('present for Adam')).toBeUndefined();
  });
});
