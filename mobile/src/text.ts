import { tokenizeWikiLinks, wikiReferenceDisplay } from '@bluetape/core/wiki';

/** Family text as plain words: `[[recipe:id|Stew]]` reads "Stew", and bold and heading marks go. */
export function plainText(source: string): string {
  return tokenizeWikiLinks(source)
    .map((token) => (token.kind === 'text' ? token.text : wikiReferenceDisplay(token)))
    .join('')
    .replace(/\*\*/g, '')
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

export interface NoteLine {
  kind: 'heading' | 'bullet' | 'text';
  text: string;
}

/** A note line by line. A line that is all bold, or marked `#`, is a heading. */
export function noteLines(source: string): NoteLine[] {
  return source
    .split('\n')
    .map((raw): NoteLine => {
      const line = raw.trim();
      const text = plainText(line).trim();
      if (/^#+\s/.test(line) || /^\*\*[^*]+\*\*:?$/.test(line)) return { kind: 'heading', text };
      const bullet = /^[\u2022\-*]\s*(?!\*)(.+)$/.exec(line);
      if (bullet) return { kind: 'bullet', text: plainText(bullet[1]!).trim() };
      return { kind: 'text', text };
    })
    .filter((line) => line.text);
}

/** Burmese stacks marks above and below its letters, so its lines need more room. */
export function tallText(text: string, fontSize: number): { lineHeight: number } | undefined {
  return /[\u1000-\u109F]/.test(text) ? { lineHeight: Math.round(fontSize * 1.5) } : undefined;
}
