import type { Page } from '@bluetape/core/contracts';
import { firstLine, plainText } from './text';

/** Where the thing is, or else the first line written about it. */
export function noteLine(note: Page): string {
  return plainText(note.location ?? '').trim() || firstLine(note.content);
}

/** Keeps the notes that have every typed word somewhere in them. */
export function searchNotes(notes: Page[], query: string): Page[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return notes.filter((note) => {
    const text = plainText(`${note.title}\n${note.location ?? ''}\n${note.content}`).toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
