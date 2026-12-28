import { describe, expect, it } from 'vitest';
import { commonItemNamed, commonItems, commonNameFor, itemKey } from './index';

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

  it('are named in the reader\'s language, whoever wrote them', () => {
    expect(commonNameFor('Coconut milk 400 ml', 'en', 'id')).toBe('Santan');
    expect(commonNameFor('Eggs', 'id', 'en')).toBeNull();
    expect(commonNameFor('Sabun cuci piring', 'en', 'en')).toBe('Dish soap');
    expect(commonNameFor('Brinjal', 'en', 'en')).toBeNull();
    expect(commonNameFor('Present for Adam', 'en', 'id')).toBeNull();
  });

  it('share a key across names and languages', () => {
    expect(itemKey('Santan')).toBe(itemKey('2 cans coconut milk'));
    expect(itemKey('A4 paper')).not.toBe(itemKey('A3 paper'));
  });
});
