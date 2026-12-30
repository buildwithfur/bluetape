import { describe, expect, it } from 'vitest';
import { breakable, firstLine, noteLines, noteSummary, plainText, textParts } from './text';

describe('plainText', () => {
  it('shows the name of a linked recipe or note', () => {
    expect(plainText('Dinner [[recipe:abc123|Chicken stew]]')).toBe('Dinner Chicken stew');
    expect(plainText('See [[Spare keys]]')).toBe('See Spare keys');
  });

  it('drops bold and heading marks but keeps bullets and lines', () => {
    expect(plainText('# Night\n• Towels\n**Not wool**')).toBe('Night\n• Towels\nNot wool');
  });
});

describe('firstLine', () => {
  it('skips blank lines', () => {
    expect(firstLine('\n\n  Hall drawer \nLeft side')).toBe('Hall drawer');
    expect(firstLine('')).toBe('');
  });
});

describe('noteLines', () => {
  it('tells headings and bullets from plain lines, and drops blank ones', () => {
    expect(noteLines('**Morning**\n• Towels\n- Not the [[Wool]]\n\nThen **dry**')).toMatchObject([
      { kind: 'heading', text: 'Morning' },
      { kind: 'bullet', text: 'Towels' },
      { kind: 'bullet', text: 'Not the Wool' },
      { kind: 'text', text: 'Then dry' },
    ]);
  });

  it('does not take bold words at the start for a bullet', () => {
    expect(noteLines('**Quick** wash')).toMatchObject([{ kind: 'text', text: 'Quick wash' }]);
  });
});

describe('numbered lines', () => {
  it('keep their own numbers', () => {
    expect(noteLines('1. Soak\n2) Rinse\n2026 plans\n3.5 kg')).toMatchObject([
      { kind: 'number', mark: '1.', text: 'Soak' },
      { kind: 'number', mark: '2.', text: 'Rinse' },
      { kind: 'text', text: '2026 plans' },
      { kind: 'text', text: '3.5 kg' },
    ]);
  });
});

describe('textParts', () => {
  it('finds family links, also inside bold words', () => {
    expect(textParts('Cook **the [[recipe:r1|Stew]]** now')).toEqual([
      { text: 'Cook ' },
      { text: 'the ', bold: true },
      { text: 'Stew', target: 'recipe:r1', bold: true },
      { text: ' now' },
    ]);
  });

  it('finds web links and leaves the full stop out', () => {
    expect(textParts('See https://a.sg/b?c=1. Or [the shop](https://shop.sg)')).toEqual([
      { text: 'See ' },
      { text: 'https://a.sg/b?c=1', url: 'https://a.sg/b?c=1' },
      { text: '. Or ' },
      { text: 'the shop', url: 'https://shop.sg' },
    ]);
  });

  it('never makes a link of anything but a web address', () => {
    expect(textParts('[x](javascript:alert) tel:123')).toEqual([
      { text: '[x](javascript:alert) tel:123' },
    ]);
  });
});

describe('noteSummary', () => {
  it('joins a heading to the line under it', () => {
    expect(noteSummary('**Morning**\n\n• Towels\n• Wool')).toBe('Morning: Towels');
    expect(noteSummary('Kitchen last')).toBe('Kitchen last');
    expect(noteSummary('')).toBe('');
  });
});

describe('breakable', () => {
  const parts = (text: string) => breakable(text).split('\u200b');
  it('marks where Burmese syllables start', () => {
    expect(parts('ကျော်ကျော်')).toEqual(['ကျော်', 'ကျော်']);
    expect(parts('ဘယ်သူမှ')).toEqual(['ဘယ်', 'သူ', 'မှ']);
  });
  it('keeps stacked letters and other names whole', () => {
    expect(parts('မန္တလေး')).toEqual(['မန္တ', 'လေး']);
    expect(parts('Nur Aisyah')).toEqual(['Nur Aisyah']);
  });
});
