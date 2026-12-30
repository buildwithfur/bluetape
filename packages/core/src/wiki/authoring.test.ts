// @ts-nocheck -- core's tsc build has no vitest types; tests run via vitest.
import { describe, expect, it } from 'vitest';
import { closeLinks, linksIn, linkTo, openLinks, suggestLinks, visibleText } from './authoring.js';

const keys = { id: 'n1', title: 'Spare keys', type: 'item' };
const rule = { id: 'u1', title: 'Shoes off at the door', type: 'rule' };
const stew = { id: 'r1', title: 'Chicken stew', type: 'recipe' };
const rice = { id: 'r2', title: 'Chicken stew with rice', type: 'recipe' };
const theatre = { id: 'n5', title: 'Theatre tickets', type: 'item' };
const targets = [keys, rule, stew, rice, theatre];

const titles = (text, links = []) =>
  suggestLinks(text, targets, links)?.matches.map(({ title }) => title) ?? [];

describe('openLinks and closeLinks', () => {
  it('shows stored links as plain titles and stores them again unchanged', () => {
    const stored = 'Cook [[recipe:r1|Chicken stew]], see [[page:n1|the keys]] and [[Old note]].';
    const { text, links } = openLinks(stored);
    expect(text).toBe('Cook Chicken stew, see the keys and Old note.');
    expect(closeLinks(text, links, targets)).toBe(stored);
    expect(visibleText(stored)).toBe('Cook Chicken stew, see the keys and Old note.');
  });

  it('links a title typed in full, taking the longest', () => {
    expect(closeLinks('@chicken stew with rice @Spare keys', [], targets)).toBe(
      '[[recipe:r2|Chicken stew with rice]] [[page:n1|Spare keys]]',
    );
  });

  it('leaves other @ signs alone', () => {
    for (const text of ['me@spare keys', '@Spare keyset', '@ Spare keys', '@nobody', '@']) {
      expect(closeLinks(text, [], targets)).toBe(text);
    }
  });

  it('drops a link whose title was deleted from the text', () => {
    expect(closeLinks('Cook Chicken', [linkTo(stew)], targets)).toBe('Cook Chicken');
    expect(linksIn('Cook Chicken', [linkTo(stew)])).toEqual([]);
    expect(linksIn('Cook Chicken stew', [linkTo(stew)])).toEqual([linkTo(stew)]);
  });

  it('links picked words once, and not inside other words', () => {
    const milk = { target: 'item:milk', label: 'Milk' };
    expect(closeLinks('Milkshake, Milk, Milk', [milk], [])).toBe(
      'Milkshake, [[item:milk|Milk]], Milk',
    );
    expect(closeLinks('Cook @Chicken stew', [linkTo(stew)], [])).toBe(
      'Cook [[recipe:r1|Chicken stew]]',
    );
  });

  it('keeps a picked link over another with the same title', () => {
    const note = { id: 'n2', title: 'Chicken stew', type: 'item' };
    expect(closeLinks('Chicken stew', [linkTo(note)], [...targets, note])).toBe(
      '[[page:n2|Chicken stew]]',
    );
    const both = '[[recipe:r1|Chicken stew]] [[page:n2|Chicken stew]]';
    const { text, links } = openLinks(both);
    expect(closeLinks(text, links, targets)).toBe(both);
  });

  it('keeps square brackets in a title from ending the link early', () => {
    const odd = linkTo({ id: 'n3', title: 'Bills [2026]', type: 'item' });
    expect(closeLinks('Bills 2026', [odd], [])).toBe('[[page:n3|Bills 2026]]');
  });
});

describe('suggestLinks', () => {
  it('offers three after @, then narrows', () => {
    expect(titles('Cook @')).toHaveLength(3);
    expect(suggestLinks('Cook @zz', targets, [])).toEqual({ start: 5, asked: true, matches: [] });
    expect(suggestLinks('Cook @zz ', targets, [])).toBeNull();
    expect(titles('Cook @chick')).toEqual(['Chicken stew', 'Chicken stew with rice']);
    expect(titles('Cook @rice')).toEqual(['Chicken stew with rice']);
    expect(suggestLinks('Cook @chick', targets, []).start).toBe(5);
  });

  it('offers a title from the last words without @', () => {
    expect(titles('Give Lina the spare')).toEqual(['Spare keys']);
    expect(titles('Give Lina the spre')).toEqual(['Spare keys']);
    expect(suggestLinks('Give Lina the spare keys', targets, []).start).toBe(14);
  });

  it('stays quiet for other words', () => {
    for (const text of ['', 'Buy bread', 'Take the lift', 'spare ', 'Go to', 'Is the', 'Lunch @ 12', 'a@b']) {
      expect(titles(text)).toEqual([]);
    }
  });

  it('does not offer what was just linked', () => {
    expect(titles('Get Spare keys ', [linkTo(keys)])).toEqual([]);
    expect(titles('Get Spare keys', [linkTo(keys)])).toEqual([]);
  });

  it('hints at a common item only by its whole name, after the family\'s own', () => {
    const milk = { id: 'coconut-milk', title: 'Coconut milk', type: 'common' };
    const chicken = { id: 'whole-chicken', title: 'Whole chicken', type: 'common' };
    const all = [chicken, milk, stew];
    const hint = (text) => suggestLinks(text, all, [])?.matches[0]?.id;
    expect(hint('Use the coconut')).toBeUndefined();
    expect(hint('Use the coconut milk')).toBe('coconut-milk');
    expect(hint('Cook chicken')).toBe('r1');
    expect(suggestLinks('@chicken', all, [])?.matches.map(({ id }) => id)).toEqual([
      'r1',
      'whole-chicken',
    ]);
  });

  it('matches Burmese words with their marks', () => {
    const note = { id: 'n4', title: 'သော့ အပို', type: 'item' };
    expect(suggestLinks('@သော့', [note], [])?.matches).toEqual([note]);
    expect(suggestLinks('သော့', [note], [])?.start).toBe(0);
  });
});
