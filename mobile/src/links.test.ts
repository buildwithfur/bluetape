import { describe, expect, it } from 'vitest';
import { linkPlace } from './links';

const targets = [
  { id: 'n1', title: 'Spare keys', type: 'item' },
  { id: 'r1', title: 'Chicken stew', type: 'recipe' },
];

describe('linkPlace', () => {
  it('opens notes, rules and recipes', () => {
    expect(linkPlace('page:n1', 'keys', targets)).toEqual({
      pathname: '/notes/[id]',
      params: { id: 'n1' },
    });
    expect(linkPlace('recipe:r1', 'Stew', targets).pathname).toBe('/recipes/[id]');
    expect(linkPlace('spare KEYS', 'spare KEYS', targets)).toEqual({
      pathname: '/notes/[id]',
      params: { id: 'n1' },
    });
  });

  it('starts a note for a link to nothing', () => {
    const newNote = { pathname: '/notes/new', params: { title: 'Bins' } };
    expect(linkPlace('Bins', 'Bins', targets)).toEqual(newNote);
    expect(linkPlace('page:gone', 'Bins', targets)).toEqual(newNote);
    expect(linkPlace('recipe:n1', 'Bins', targets)).toEqual(newNote);
  });

  it('trusts an ID while the names are still loading', () => {
    expect(linkPlace('recipe:r9', 'Soup', undefined).pathname).toBe('/recipes/[id]');
  });
});
