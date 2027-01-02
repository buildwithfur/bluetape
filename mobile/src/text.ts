import { tokenizeWikiLinks, wikiReferenceDisplay } from '@bluetape/core/wiki';

/** Family text as plain words: `[[recipe:id|Stew]]` reads "Stew", and bold and heading marks go. */
export function plainText(source: string): string {
  return textParts(source)
    .map(({ text }) => text)
    .join('')
    .replace(/^#+\s+/gm, '');
}

/** The first line with something on it, for a one-line summary. */
export function firstLine(source: string): string {
  return plainText(source).split('\n').map((line) => line.trim()).find(Boolean) ?? '';
}

/** One line that stands for a whole note: a heading brings the line under it. */
export function noteSummary(source: string): string {
  const [first, second] = noteLines(source);
  if (first?.kind !== 'heading' || !second) return first?.text ?? '';
  return `${first.text.replace(/:$/, '')}: ${second.text}`;
}

/** A run of words that look and act the same. */
export interface TextPart {
  text: string;
  bold?: true;
  /** What a family link points to: `page:<id>`, `recipe:<id>` or a title. */
  target?: string;
  url?: string;
}

const MARKED = /\*\*|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|https?:\/\/[^\s<>]*[^\s<>.,;:!?)'"\]]/g;

/** Splits family text into plain, bold and linked words. */
export function textParts(source: string): TextPart[] {
  const parts: TextPart[] = [];
  let bold = false;
  const add = (part: TextPart) => {
    if (part.text) parts.push(bold ? { ...part, bold: true } : part);
  };
  for (const token of tokenizeWikiLinks(source)) {
    if (token.kind === 'wikiLink') {
      add({ text: wikiReferenceDisplay(token), target: token.target });
      continue;
    }
    let done = 0;
    for (const match of token.text.matchAll(MARKED)) {
      add({ text: token.text.slice(done, match.index) });
      done = match.index + match[0].length;
      if (match[0] === '**') bold = !bold;
      else add({ text: match[1] ?? match[0], url: match[2] ?? match[0] });
    }
    add({ text: token.text.slice(done) });
  }
  return parts;
}

export interface NoteLine {
  kind: 'heading' | 'bullet' | 'number' | 'text';
  /** What stands before a list line: a bullet, or its own number. */
  mark?: string;
  text: string;
  parts: TextPart[];
}

const HEADING = /^#+\s+/;
const BULLET = /^[\u2022\-*]\s*(?!\*)(?=.)/;
const NUMBER = /^(\d{1,3})[.)]\s+(?=.)/;

/** A note line by line. A line that is all bold, or marked `#`, is a heading. */
export function noteLines(source: string): NoteLine[] {
  return source
    .split('\n')
    .map((raw): NoteLine => {
      const line = raw.trim();
      const read = (words: string) => {
        const parts = textParts(words.trim());
        return { text: parts.map(({ text }) => text).join('').trim(), parts };
      };
      if (HEADING.test(line) || /^\*\*[^*]+\*\*:?$/.test(line)) {
        return { kind: 'heading', ...read(line.replace(HEADING, '')) };
      }
      const number = NUMBER.exec(line);
      if (number) return { kind: 'number', mark: `${number[1]}.`, ...read(line.replace(NUMBER, '')) };
      if (BULLET.test(line)) return { kind: 'bullet', mark: '•', ...read(line.replace(BULLET, '')) };
      return { kind: 'text', ...read(line) };
    })
    .filter((line) => line.text);
}

/** Burmese stacks marks above and below its letters, so its lines need more room, the first one too. */
export function tallText(
  text: string,
  fontSize: number,
): { lineHeight: number; paddingTop: number } | undefined {
  return /[\u1000-\u109F]/.test(text)
    ? { lineHeight: Math.round(fontSize * 1.5), paddingTop: Math.round(fontSize * 0.4) }
    : undefined;
}

/**
 * Burmese has no spaces, so this marks with a hidden one where each syllable starts: at a letter
 * that isn't stacked under another, and doesn't close the syllable before it.
 */
export function breakable(text: string): string {
  return text.replace(
    /(?<!^|\s)(?<!\u1039)([\u1000-\u1021])(?![\u103a\u1039]|\u1037\u103a)/g,
    '\u200b$1',
  );
}
