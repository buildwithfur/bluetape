import { describe, expect, it } from 'vitest';
import { heardWords } from './heardWords';

const heard = (...events: unknown[]) => heardWords(JSON.stringify(events));
const words = (...texts: string[]) => texts.map((text) => ({ text, start: 0, end: 0 }));

describe('heardWords', () => {
  it('joins the settled and the newest words of a sentence', () => {
    expect(heard({ type: 'partial', open: words('Take', 'the'), tail: words('chicken') })).toEqual([
      { text: 'Take the chicken', final: false },
    ]);
  });

  it('ends a sentence and goes on with the next', () => {
    expect(
      heard(
        { type: 'eou', at: 3.4, p: 0.9 },
        { type: 'commit', words: words('Done.') },
        { type: 'partial', open: [], tail: words('Now') },
      ),
    ).toEqual([
      { text: 'Done.', final: true },
      { text: 'Now', final: false },
    ]);
  });

  it('puts no space before a word that belongs to the one before', () => {
    const [dash] = heard({ type: 'commit', words: [{ text: 'half' }, { text: '-past', join: true }] });
    expect(dash).toEqual({ text: 'half-past', final: true });
  });

  it('says nothing about silence', () => {
    expect(heard({ type: 'partial', open: [], tail: [] })).toEqual([]);
  });
});
