import type { GroceryItem, Page } from '@bluetape/core/contracts';
import { describe, expect, it } from 'vitest';
import type { WorkItem } from './day';
import { inOtherLanguage, inWords, textKey, textsOf } from './familyText';

const work = {
  kind: 'work' as const,
  row: {
    id: 't1',
    kind: 'routine',
    title: 'Cook Stew',
    storedTitle: 'Cook [[recipe:r1|Stew]]',
    titleLocale: 'en',
    note: 'No salt',
    noteLocale: null,
  } as WorkItem,
};
const grocery = (name: string, nameLocale: string | null = 'en') => ({
  kind: 'grocery' as const,
  row: { id: 'g1', name, nameLocale } as GroceryItem,
});

describe('family text', () => {
  it('lists what someone wrote, and skips empty fields', () => {
    expect(textsOf(work).map(({ ref }) => ref.field)).toEqual(['title', 'description']);
    const page = { id: 'p1', title: 'Keys', content: '', location: null } as Page;
    expect(textsOf({ kind: 'page', row: page }).map(({ ref }) => ref.field)).toEqual(['title']);
  });

  it('needs no translation in the reader’s language, or without words', () => {
    const [eggs] = textsOf(grocery('Eggs'));
    expect(inOtherLanguage(eggs!, 'en')).toBe(false);
    expect(inOtherLanguage(eggs!, 'my')).toBe(true);
    expect(inOtherLanguage(textsOf(grocery('Eggs', null))[0]!, 'en')).toBe(true);
    expect(inOtherLanguage(textsOf(grocery('12'))[0]!, 'my')).toBe(false);
  });

  it('shows translated words and keeps the links in them', () => {
    const [title] = textsOf(work);
    const words = new Map([[textKey(title!), 'Masak [[recipe:r1|Semur]]']]);
    expect(inWords(work, words).row).toMatchObject({
      title: 'Masak Semur',
      storedTitle: 'Masak [[recipe:r1|Semur]]',
      note: 'No salt',
    });
  });

  it('never shows a translation of an older text', () => {
    const words = new Map([[textKey(textsOf(grocery('Eggs'))[0]!), 'Telur']]);
    expect(inWords(grocery('Eggs'), words).row.name).toBe('Telur');
    expect(inWords(grocery('Milk'), words).row.name).toBe('Milk');
  });
});
