import { describe, expect, it } from 'vitest';
import type { Page } from '@bluetape/core/contracts';
import { foundLine, noteLine, tidyNote, toggleMark } from './notes';

const note = (values: Partial<Page>) =>
  ({ id: 'n', title: 'Note', location: null, content: '', ...values }) as Page;

describe('notes', () => {
  it('sums a note up by where it is, then by its first line', () => {
    expect(noteLine(note({ location: 'Hall drawer', content: 'Two sets' }))).toBe('Hall drawer');
    expect(noteLine(note({ content: '\n**Button 3**\nQuick wash' }))).toBe('Button 3');
    expect(noteLine(note({}))).toBe('');
  });

  it('shows the line a search found', () => {
    const keys = note({ title: 'Spare keys', location: 'Hall', content: '\u2022 Back gate\n\u2022 Letterbox' });
    expect(foundLine(keys, 'keys')).toBe('Hall');
    expect(foundLine(keys, 'letter')).toBe('Letterbox');
  });

  it('marks the line the cursor is on, and unmarks it', () => {
    expect(toggleMark('Keys\nFront door', 7, 'list')).toEqual({
      text: 'Keys\n\u2022 Front door',
      cursor: 9,
    });
    expect(toggleMark('Keys\n\u2022 Front door', 9, 'heading').text).toBe('Keys\n# Front door');
    expect(toggleMark('# Keys', 0, 'heading')).toEqual({ text: 'Keys', cursor: 0 });
    expect(toggleMark('', 0, 'list')).toEqual({ text: '\u2022 ', cursor: 2 });
  });

  it('drops marks with nothing after them', () => {
    expect(tidyNote('# \n\u2022 Towels\n\u2022 \n\n')).toBe('\u2022 Towels');
  });
});
