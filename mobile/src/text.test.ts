import { describe, expect, it } from 'vitest';
import { firstLine, plainText } from './text';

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
