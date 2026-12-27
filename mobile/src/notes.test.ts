import { describe, expect, it } from 'vitest';
import type { Page } from '@bluetape/core/contracts';
import { noteLine, searchNotes } from './notes';

const note = (values: Partial<Page>) =>
  ({ id: 'n', title: 'Note', location: null, content: '', ...values }) as Page;

describe('notes', () => {
  it('sums a note up by where it is, then by its first line', () => {
    expect(noteLine(note({ location: 'Hall drawer', content: 'Two sets' }))).toBe('Hall drawer');
    expect(noteLine(note({ content: '\n**Button 3**\nQuick wash' }))).toBe('Button 3');
    expect(noteLine(note({}))).toBe('');
  });

  it('finds words in any part of the note', () => {
    const notes = [
      note({ id: 'keys', title: 'Spare keys', location: 'Hall drawer' }),
      note({ id: 'wash', title: 'Washing machine', content: 'Quick wash is button 3' }),
    ];
    expect(searchNotes(notes, 'hall KEYS').map((row) => row.id)).toEqual(['keys']);
    expect(searchNotes(notes, 'button').map((row) => row.id)).toEqual(['wash']);
    expect(searchNotes(notes, ' ')).toHaveLength(2);
  });
});
