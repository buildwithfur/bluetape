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
