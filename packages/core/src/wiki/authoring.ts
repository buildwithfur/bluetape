/**
 * Writing links as `@Title`. Stored text keeps `[[page:<id>|Title]]`, so a link
 * survives a rename; people only ever see and type the title.
 */
import {
  tokenizeWikiLinks,
  wikiReferenceDisplay,
  wikiTargetKey,
  type WikiTargetRecord,
} from './wiki.js';

export type LinkTarget = Pick<WikiTargetRecord, 'id' | 'title' | 'type'>;

/** A link in text that is being written: `@label` stands for it. */
export interface TextLink {
  target: string;
  label: string;
}

export interface LinkSuggestions {
  /** Where the words to replace begin. They end where the text does. */
  start: number;
  matches: LinkTarget[];
}

const WORD = /[\p{L}\p{N}\p{M}]+/gu;
const WORD_CHARACTER = /[\p{L}\p{N}\p{M}]/u;
const ASKED_LIMIT = 50;
const UNASKED_LIMIT = 3;
const LONGEST_QUERY = 60;
/** Too common to say on their own what a title is about. */
const SMALL_WORDS = new Set(['and', 'for', 'the', 'with', 'dan', 'untuk', 'yang']);

/** Stored text as it reads, with each link as its title. */
export function visibleText(stored: string): string {
  return tokenizeWikiLinks(stored)
    .map((token) => (token.kind === 'text' ? token.text : wikiReferenceDisplay(token)))
    .join('');
}

export function linkTo(target: LinkTarget): TextLink {
  return {
    target: wikiTargetKey(target),
    // Square brackets would end the stored link early.
    label: target.title.replace(/[[\]]/g, '').trim(),
  };
}

/** Stored text turned into text to edit, and the links in it. */
export function openLinks(stored: string): { text: string; links: TextLink[] } {
  const links: TextLink[] = [];
  const text = tokenizeWikiLinks(stored)
    .map((token) => {
      if (token.kind === 'text') return token.text;
      const label = wikiReferenceDisplay(token);
      links.push({ target: token.target, label });
      return `@${label}`;
    })
    .join('');
  return { text, links };
}

interface Mention {
  start: number;
  end: number;
  link: TextLink;
}

const startsWord = (text: string, index: number): boolean =>
  index === 0 || !WORD_CHARACTER.test(text[index - 1]!);

function findMentions(text: string, links: TextLink[]): Mention[] {
  const left = links.filter(({ label }) => label);
  const mentions: Mention[] = [];
  let index = text.indexOf('@');
  while (index !== -1) {
    const from = index + 1;
    const [link] = startsWord(text, index)
      ? left
          .filter(({ label }) => {
            const end = from + label.length;
            return (
              text.slice(from, end).toLowerCase() === label.toLowerCase() &&
              !WORD_CHARACTER.test(text[end] ?? '')
            );
          })
          // Stable, so of two links with one title the earlier is used first.
          .sort((a, b) => b.label.length - a.label.length)
      : [];
    if (!link) {
      index = text.indexOf('@', from);
      continue;
    }
    const end = from + link.label.length;
    mentions.push({ start: index, end, link });
    const later = left.some((other) => other !== link && other.label === link.label);
    if (later) left.splice(left.indexOf(link), 1);
    index = text.indexOf('@', end);
  }
  return mentions;
}

/** Edited text turned back into stored text. A title typed in full after `@` is a link too. */
export function closeLinks(text: string, links: TextLink[], targets: LinkTarget[]): string {
  const picked = new Set(links.map(({ label }) => label.toLowerCase()));
  const typed = targets.map(linkTo).filter(({ label }) => !picked.has(label.toLowerCase()));
  let stored = '';
  let done = 0;
  for (const { start, end, link } of findMentions(text, [...links, ...typed])) {
    stored += text.slice(done, start);
    stored += link.target === link.label ? `[[${link.label}]]` : `[[${link.target}|${link.label}]]`;
    done = end;
  }
  return stored + text.slice(done);
}

function editDistance(left: string, right: string): number {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= right.length; column += 1) {
      current[column] = Math.min(
        current[column - 1]! + 1,
        previous[column]! + 1,
        previous[column - 1]! + (left[row - 1] === right[column - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[right.length]!;
}

const wordsOf = (text: string): string[] => text.toLowerCase().match(WORD) ?? [];

/** How well a title fits what was typed after `@`; 0 is no match. */
function askedScore(query: string, title: string): number {
  const wanted = query.toLowerCase().trim();
  const name = title.toLowerCase();
  if (!wanted) return 1;
  if (name.startsWith(wanted)) return 4;
  if (` ${wordsOf(title).join(' ')}`.includes(` ${wordsOf(query).join(' ')}`)) return 3;
  return name.includes(wanted) ? 2 : 0;
}

/** The last one to three words, when they look like the start of a title. */
function unaskedMatch(text: string, from: number, title: string) {
  const words = [...text.slice(from).matchAll(WORD)].map((match) => ({
    word: match[0].toLowerCase(),
    start: from + match.index,
  }));
  const last = words.at(-1);
  if (!last || last.start + last.word.length !== text.length || last.word.length < 3) return null;

  const titleWords = wordsOf(title);
  const isShort = titleWords.length <= 2;
  for (const length of [3, 2, 1]) {
    const phrase = words.slice(-length);
    if (phrase.length < length) continue;
    if (phrase.every(({ word }) => SMALL_WORDS.has(word))) continue;
    const said = phrase.map(({ word }) => word).join(' ');
    if (!` ${titleWords.join(' ')}`.includes(` ${said}`)) continue;
    // One common word says little about a long title, unless it opens it.
    if (length === 1 && !isShort && !titleWords[0]!.startsWith(said)) continue;
    return { start: phrase[0]!.start, score: 100 + length * 20 + said.length };
  }

  const first = titleWords[0] ?? '';
  const slips = first.length <= 5 ? 1 : 2;
  return isShort && !SMALL_WORDS.has(last.word) && editDistance(last.word, first) <= slips
    ? { start: last.start, score: 50 + last.word.length }
    : null;
}

/**
 * What the words just before the cursor could link to: anything after `@`,
 * otherwise only a few good matches. Null when there is nothing to offer.
 */
export function suggestLinks(
  beforeCursor: string,
  targets: LinkTarget[],
  links: TextLink[],
): LinkSuggestions | null {
  const mentions = findMentions(beforeCursor, links);
  const from = mentions.at(-1)?.end ?? 0;
  const linked = new Set(mentions.map(({ link }) => link.target));
  const open = targets.filter((target) => !linked.has(linkTo(target).target));
  const byName = (a: LinkTarget, b: LinkTarget) => a.title.localeCompare(b.title);

  const at = beforeCursor.lastIndexOf('@');
  const query = beforeCursor.slice(at + 1);
  if (
    at >= from &&
    startsWord(beforeCursor, at) &&
    !query.includes('\n') &&
    query.length <= LONGEST_QUERY &&
    !/^\s/.test(query)
  ) {
    const matches = open
      .map((target) => ({ target, score: askedScore(query, target.title) }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score || byName(a.target, b.target))
      .slice(0, ASKED_LIMIT)
      .map(({ target }) => target);
    if (matches.length > 0) return { start: at, matches };
  }

  const found = open
    .flatMap((target) => {
      const match = unaskedMatch(beforeCursor, from, target.title);
      return match ? [{ target, ...match }] : [];
    })
    .sort((a, b) => b.score - a.score || byName(a.target, b.target));
  const best = found[0];
  if (!best) return null;
  return {
    start: best.start,
    matches: found
      .filter(({ start }) => start === best.start)
      .slice(0, UNASKED_LIMIT)
      .map(({ target }) => target),
  };
}
