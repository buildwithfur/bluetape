import { describe, expect, it } from 'vitest';
import { linkedThing, linkHref, linksOf } from './links';

const targets = [
  { id: 'n1', title: 'Spare keys', type: 'item' },
  { id: 'u1', title: 'No shoes', type: 'rule' },
  { id: 'r1', title: 'Chicken stew', type: 'recipe' },
];

describe('linkedThing', () => {
  it('finds notes, rules, recipes and common items', () => {
    expect(linkedThing('page:n1', targets)?.title).toBe('Spare keys');
    expect(linkedThing('spare KEYS', targets)?.id).toBe('n1');
    expect(linkedThing('page:u1', targets)?.type).toBe('rule');
    expect(linkedThing('recipe:r1', targets)?.id).toBe('r1');
    expect(linkedThing('item:coconut-milk', undefined)?.type).toBe('common');
  });

  it('finds nothing when the thing is gone', () => {
    for (const target of ['Bins', 'page:gone', 'recipe:n1', 'item:gone']) {
      expect(linkedThing(target, targets)).toBeNull();
    }
  });

  it('knows the page each one has', () => {
    expect(linkHref(targets[1]!).pathname).toBe('/notes/[id]');
    expect(linkHref(targets[2]!).pathname).toBe('/recipes/[id]');
    expect(linkHref({ id: 'eggs', type: 'common' }).pathname).toBe('/things/[id]');
  });
});

describe('linksOf', () => {
  it('lists each thing once, from every text', () => {
    expect(linksOf('Cook [[recipe:r1|Stew]]', null, 'See [[Bins]], [[recipe:r1|it]]')).toEqual([
      { target: 'recipe:r1', label: 'Stew' },
      { target: 'Bins', label: 'Bins' },
    ]);
  });
});
