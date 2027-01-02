// @ts-nocheck -- core's tsc build has no vitest types; tests run via vitest.
import { describe, expect, it } from 'vitest';
import {
  buildWikiTargetIndex,
  canonicalizeWikiReferences,
  parseWikiReferences,
  resolveWikiTarget,
  tokenizeWikiLinks,
  wikiReferenceDisplay,
} from './wiki.js';

const index = buildWikiTargetIndex([
  { id: 'page_1', title: 'Groceries', slug: 'groceries', type: 'item' },
  { id: 'page_2', title: 'House Rules', slug: 'house-rules', type: 'rule' },
  { id: 'page_3', title: 'Allergy List', slug: 'allergy-list', type: 'item' },
]);

describe('tokenizeWikiLinks', () => {
  it('keeps text and links in source order with ranges', () => {
    const content = 'Buy [[Groceries]] then [[House Rules|rules]].';
    const tokens = tokenizeWikiLinks(content);

    expect(tokens.map((token) => token.kind)).toEqual([
      'text',
      'wikiLink',
      'text',
      'wikiLink',
      'text',
    ]);
    const link = tokens[1];
    expect(link).toMatchObject({
      target: 'Groceries',
      start: 4,
      end: 17,
      raw: '[[Groceries]]',
    });
    expect(tokens[3]).toMatchObject({
      target: 'House Rules',
      label: 'rules',
      raw: '[[House Rules|rules]]',
    });
    expect(tokens[4].text).toBe('.');
  });

  it('trims spaces around target and label', () => {
    expect(parseWikiReferences('[[  Groceries  |  shopping list  ]]')).toEqual([
      {
        target: 'Groceries',
        label: 'shopping list',
        start: 0,
        end: 35,
        raw: '[[  Groceries  |  shopping list  ]]',
      },
    ]);
  });

  it('treats blank labels as absent', () => {
    const [reference] = parseWikiReferences('[[Groceries|   ]]');
    expect(reference.target).toBe('Groceries');
    expect(reference.label).toBeUndefined();
  });

  it('ignores empty targets, unclosed openers, and escaped openers', () => {
    expect(parseWikiReferences('[[|Label]]')).toEqual([]);
    expect(parseWikiReferences('[[Groceries')).toEqual([]);
    expect(parseWikiReferences('\\[[Groceries]]')).toEqual([]);
    expect(parseWikiReferences('\\\\[[Groceries]]')[0]?.target).toBe(
      'Groceries',
    );
  });

  it('handles multiple references on one line and duplicates', () => {
    const references = parseWikiReferences(
      '[[Groceries]] [[house rules]] [[GROCERIES]]',
    );
    expect(references.map((reference) => reference.target)).toEqual([
      'Groceries',
      'house rules',
    ]);

    const tokens = tokenizeWikiLinks(
      '[[Groceries]] [[house rules]] [[GROCERIES]]',
    );
    expect(tokens.filter((token) => token.kind === 'wikiLink')).toHaveLength(3);
  });

  it('treats a bare pipe-containing target without label correctly', () => {
    expect(parseWikiReferences('[[a|b|c]]')[0]).toMatchObject({
      target: 'a',
      label: 'b|c',
    });
  });
});

describe('resolveWikiTarget', () => {
  it('resolves exact titles, case-insensitively, and by canonical id', () => {
    expect(resolveWikiTarget('Groceries', index)?.id).toBe('page_1');
    expect(resolveWikiTarget('groceries', index)?.id).toBe('page_1');
    expect(resolveWikiTarget('  House Rules ', index)?.id).toBe('page_2');
    expect(resolveWikiTarget('page:page_3', index)?.id).toBe('page_3');
    expect(resolveWikiTarget('PAGE:page_3', index)?.id).toBe('page_3');
  });

  it('returns null for broken, empty, and wrong-prefix targets', () => {
    expect(resolveWikiTarget('Missing', index)).toBeNull();
    expect(resolveWikiTarget('', index)).toBeNull();
    expect(resolveWikiTarget('recipe:page_1', index)).toBeNull();
    expect(resolveWikiTarget('page:nope', index)).toBeNull();
  });
});

describe('canonicalizeWikiReferences', () => {
  it('rewrites resolved references to stable page ids with labels', () => {
    expect(
      canonicalizeWikiReferences(
        'See [[Groceries]] and [[House Rules|the rules]].',
        index,
      ),
    ).toBe(
      'See [[page:page_1|Groceries]] and [[page:page_2|the rules]].',
    );
  });

  it('leaves broken, escaped, and empty references untouched', () => {
    expect(
      canonicalizeWikiReferences(
        '[[Missing]] and \\[[Groceries]] and [[|x]]',
        index,
      ),
    ).toBe('[[Missing]] and \\[[Groceries]] and [[|x]]');
  });

  it('is idempotent for canonical content', () => {
    const once = canonicalizeWikiReferences('[[Groceries]]', index);
    expect(canonicalizeWikiReferences(once, index)).toBe(once);
  });

  it('does not treat a reference inside an escaped opener as a link', () => {
    const content = 'a \\[[Groceries]] b';
    expect(canonicalizeWikiReferences(content, index)).toBe(content);
  });
});

describe('wikiReferenceDisplay', () => {
  it('prefers the authored label over the target', () => {
    const [reference] = parseWikiReferences('[[Groceries|food]]');
    expect(wikiReferenceDisplay(reference)).toBe('food');
    expect(
      wikiReferenceDisplay(parseWikiReferences('[[Groceries]]')[0]),
    ).toBe('Groceries');
  });
});
