import type { Page } from '@bluetape/core/contracts';
import { firstLine, noteLines, plainText } from './text';

/** Where the thing is, or else the first line written about it. */
export function noteLine(note: Page): string {
  return plainText(note.location ?? '').trim() || firstLine(note.content);
}

/** What to show under a search result: its summary, or the line the words were found on. */
export function foundLine(page: Page, query: string): string {
  const q = query.trim().toLowerCase();
  const has = (text: string | null) => (text ?? '').toLowerCase().includes(q);
  if (has(page.title) || has(page.location)) return noteLine(page);
  return noteLines(page.content).find((line) => has(line.text))?.text ?? noteLine(page);
}

const MARK = { heading: '# ', list: '\u2022 ' } as const;
const ANY_MARK = /^(#+|[\u2022*-])\s+/;

/** Turns the line the cursor is on into a heading or list line, or back into plain text. */
export function toggleMark(
  text: string,
  cursor: number,
  kind: keyof typeof MARK,
): { text: string; cursor: number } {
  const start = text.lastIndexOf('\n', cursor - 1) + 1;
  const next = text.indexOf('\n', cursor);
  const end = next === -1 ? text.length : next;
  const line = text.slice(start, end);
  const plain = line.replace(ANY_MARK, '');
  const changed = line.startsWith(MARK[kind]) ? plain : MARK[kind] + plain;
  return {
    text: text.slice(0, start) + changed + text.slice(end),
    cursor: Math.max(start, cursor + changed.length - line.length),
  };
}

/** Drops list and heading marks with nothing after them, and blank space around the text. */
export function tidyNote(text: string): string {
  return text
    .split('\n')
    .filter((line) => !/^\s*(#+|[\u2022*-])\s*$/.test(line))
    .join('\n')
    .trim();
}
