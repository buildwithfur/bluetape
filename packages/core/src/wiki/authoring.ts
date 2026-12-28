/**
 * Writing links. `@` finds something to link, and picking it writes its plain
 * title. Stored text keeps `[[page:<id>|Title]]`, so a link survives a rename;
 * people only ever see and type the title.
 */
import {
  COMMON_ITEM,
  tokenizeWikiLinks,
  wikiReferenceDisplay,
  wikiTargetKey,
  type WikiTargetRecord,
} from './wiki.js';

export type LinkTarget = Pick<WikiTargetRecord, 'id' | 'title' | 'type'>;

/** A link in text that is being written: the words `label` stand for it. */
export interface TextLink {
  target: string;
  label: string;
}

export interface LinkSuggestions {
  /** Where the words to replace begin. They end where the text does. */
  start: number;
  /** The person typed `@`. Without it, a match is only a hint. */
  asked: boolean;
  matches: LinkTarget[];
}

const WORD = /[\p{L}\p{N}\p{M}]+/gu;
const WORD_CHARACTER = /[\p{L}\p{N}\p{M}]/u;
const ASKED_LIMIT = 3;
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
      return label;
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

const standsAlone = (text: string, start: number, end: number): boolean =>
  startsWord(text, start) && !WORD_CHARACTER.test(text[end] ?? '');

/**
 * Where each link's words are, in the order of the text. A link whose words
 * were deleted is left out. An `@` still in front of the words goes with them.
 */
function findMentions(text: string, links: TextLink[]): Mention[] {
  const mentions: Mention[] = [];
  const isFree = (start: number, end: number) =>
    mentions.every((mention) => end <= mention.start || start >= mention.end);
  // Longest first, so that "Chicken" is not found inside "Chicken stew". Stable, so of two
  // links with one title the earlier gets the earlier words.
  for (const link of [...links].sort((a, b) => b.label.length - a.label.length)) {
    if (!link.label) continue;
    let start = text.indexOf(link.label);
    while (start !== -1) {
      const end = start + link.label.length;
      if (standsAlone(text, start, end) && isFree(start, end)) {
        const at = start - 1;
        const from = text[at] === '@' && startsWord(text, at) ? at : start;
        mentions.push({ start: from, end, link });
        break;
      }
      start = text.indexOf(link.label, start + 1);
    }
  }
  return mentions.sort((a, b) => a.start - b.start);
}

/** Titles typed in full after `@` without being picked. */
function findTyped(text: string, targets: LinkTarget[]): Mention[] {
  const links = targets
    .map(linkTo)
    .filter(({ label }) => label)
    .sort((a, b) => b.label.length - a.label.length);
  return [...text.matchAll(/@/g)].flatMap(({ index }) => {
    if (!startsWord(text, index)) return [];
    const link = links.find(({ label }) => {
      const end = index + 1 + label.length;
      return (
        text.slice(index + 1, end).toLowerCase() === label.toLowerCase() &&
        !WORD_CHARACTER.test(text[end] ?? '')
      );
    });
    return link ? [{ start: index, end: index + 1 + link.label.length, link }] : [];
  });
}

/** The links whose words are still in the text, each target once. */
export function linksIn(text: string, links: TextLink[]): TextLink[] {
  const seen = new Set<string>();
  return findMentions(text, links).flatMap(({ link }) => {
    if (seen.has(link.target)) return [];
    seen.add(link.target);
    return [link];
  });
}

/** Edited text turned back into stored text. A title typed in full after `@` is a link too. */
export function closeLinks(text: string, links: TextLink[], targets: LinkTarget[]): string {
  const picked = findMentions(text, links);
  const typed = findTyped(text, targets).filter(({ start, end }) =>
    picked.every((mention) => end <= mention.start || start >= mention.end),
  );
  let stored = '';
  let done = 0;
  for (const { start, end, link } of [...picked, ...typed].sort((a, b) => a.start - b.start)) {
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
function unaskedMatch(text: string, from: number, { title, type }: LinkTarget) {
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
    // Nearly every note names something to buy, so only its whole name counts.
    if (type === COMMON_ITEM && said !== titleWords.join(' ')) continue;
    if (!` ${titleWords.join(' ')}`.includes(` ${said}`)) continue;
    // One common word says little about a long title, unless it opens it.
    if (length === 1 && !isShort && !titleWords[0]!.startsWith(said)) continue;
    const own = type === COMMON_ITEM ? 0 : 100;
    return { start: phrase[0]!.start, score: own + 100 + length * 20 + said.length };
  }

  const first = titleWords[0] ?? '';
  const slips = first.length <= 5 ? 1 : 2;
  return type !== COMMON_ITEM && isShort && !SMALL_WORDS.has(last.word) && editDistance(last.word, first) <= slips
    ? { start: last.start, score: 50 + last.word.length }
    : null;
}

/**
 * What the words just before the cursor could link to: a few matches for what
 * follows `@`, which can be none at all, or one good hint without it. Null when
 * there is nothing to offer.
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
  const isCommon = ({ type }: LinkTarget) => Number(type === COMMON_ITEM);
  // The family's own things come before common ones.
  const inOrder = (a: LinkTarget, b: LinkTarget) =>
    isCommon(a) - isCommon(b) || a.title.localeCompare(b.title);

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
      .sort((a, b) => b.score - a.score || inOrder(a.target, b.target))
      .slice(0, ASKED_LIMIT)
      .map(({ target }) => target);
    if (matches.length > 0 || !/\s/.test(query)) return { start: at, asked: true, matches };
  }

  const [best] = open
    .flatMap((target) => {
      const match = unaskedMatch(beforeCursor, from, target);
      return match ? [{ target, ...match }] : [];
    })
    .sort((a, b) => b.score - a.score || inOrder(a.target, b.target));
  return best ? { start: best.start, asked: false, matches: [best.target] } : null;
}
