import { describe, expect, it } from 'vitest';
import type { Page } from '@bluetape/core/contracts';
import { foundLine, noteLine, tidyNote } from './notes';
import { noteLines } from './text';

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

  it('keeps the headings, lists and bold words of a saved note', () => {
    const saved = '# Meals\n\u2022 One scoop\n- Fresh water\n1. Wash the bowl\n\n**No** milk';
    expect(tidyNote(saved)).toBe(saved);
    expect(noteLines(tidyNote(saved)).map(({ kind }) => kind)).toEqual([
      'heading',
      'bullet',
      'bullet',
      'number',
      'text',
    ]);
  });

  it('drops marks with nothing after them', () => {
    expect(tidyNote('# \n\u2022 Towels\n\u2022 \n\n')).toBe('\u2022 Towels');
  });
});
