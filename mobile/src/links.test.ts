import { describe, expect, it } from 'vitest';
import { linkPlace } from './links';

const targets = [
  { id: 'n1', title: 'Spare keys', type: 'item' },
  { id: 'u1', title: 'No shoes', type: 'rule' },
  { id: 'r1', title: 'Chicken stew', type: 'recipe' },
];

describe('linkPlace', () => {
  it('opens notes, rules and recipes', () => {
    const note = { icon: 'notes', href: { pathname: '/notes/[id]', params: { id: 'n1' } } };
    expect(linkPlace('page:n1', targets)).toEqual(note);
    expect(linkPlace('spare KEYS', targets)).toEqual(note);
    expect(linkPlace('page:u1', targets)?.icon).toBe('pin');
    expect(linkPlace('recipe:r1', targets)?.href.pathname).toBe('/recipes/[id]');
  });

  it('leads nowhere when the thing is gone', () => {
    for (const target of ['Bins', 'page:gone', 'recipe:n1']) {
      expect(linkPlace(target, targets)).toBeNull();
    }
  });

  it('trusts an ID while the names are still loading', () => {
    expect(linkPlace('recipe:r9', undefined)?.href.pathname).toBe('/recipes/[id]');
  });
});
