import { describe, expect, it } from 'vitest';
import { firstLine, noteLines, noteSummary, plainText } from './text';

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
    expect(noteLines('**Morning**\n• Towels\n- Not the [[Wool]]\n\nThen **dry**')).toEqual([
      { kind: 'heading', text: 'Morning' },
      { kind: 'bullet', text: 'Towels' },
      { kind: 'bullet', text: 'Not the Wool' },
      { kind: 'text', text: 'Then dry' },
    ]);
  });

  it('does not take bold words at the start for a bullet', () => {
    expect(noteLines('**Quick** wash')).toEqual([{ kind: 'text', text: 'Quick wash' }]);
  });
});

describe('noteSummary', () => {
  it('joins a heading to the line under it', () => {
    expect(noteSummary('**Morning**\n\n• Towels\n• Wool')).toBe('Morning: Towels');
    expect(noteSummary('Kitchen last')).toBe('Kitchen last');
    expect(noteSummary('')).toBe('');
  });
});
