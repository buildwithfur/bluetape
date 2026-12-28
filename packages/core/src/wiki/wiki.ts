/**
 * Pure `[[wiki link]]` lexing and resolution.
 *
 * This module is shared by web, Expo, and the API: it has no DOM, React, or
 * Node dependencies. The API uses it to rebuild `links` rows on save; clients
 * use the token stream to render markdown without re-parsing with another
 * regex.
 *
 * Behaviour intentionally mirrors the previous Convex lexer
 * (`convex/wiki.ts`) and the web markdown plugin (`src/lib/wiki.ts`):
 * - `[[Target]]` and `[[Target|Label]]`; target and label are trimmed.
 * - References are case-insensitive for de-duplication and title lookup.
 * - Broken references are left untouched; callers decide how to render them.
 * - An empty target (`[[|Label]]`) is not a reference.
 * - A backslash-escaped opener (`\[[Target]]`) is not a reference.
 * - Stored canonical form is `[[page:<id>|Label]]`.
 */

const PAGE_ID_PREFIX = 'page:';
const RECIPE_ID_PREFIX = 'recipe:';
const COMMON_ITEM_PREFIX = 'item:';
/** The type of a common item from `items`, which every family has. */
export const COMMON_ITEM = 'common';

export interface WikiReference {
  /** Trimmed target text exactly as authored (a title or `page:<id>`). */
  target: string;
  /** Trimmed display label; `undefined` when absent or blank. */
  label?: string;
  /** Index of the opening `[`. */
  start: number;
  /** Index just past the closing `]]`. */
  end: number;
  /** Raw source slice, e.g. `[[Groceries|Shopping]]`. */
  raw: string;
}

/** One token in the inline content stream. */
export type WikiToken =
  | { kind: 'text'; text: string; start: number; end: number }
  | ({ kind: 'wikiLink' } & WikiReference);

/** A resolvable record (page or, later, recipe) for link resolution. */
export interface WikiTargetRecord {
  id: string;
  title: string;
  slug?: string | null;
  type: string;
}

export interface WikiTargetIndex {
  byId: Map<string, WikiTargetRecord>;
  /** Exact-title lookup; the first record wins on a duplicate title. */
  byTitle: Map<string, WikiTargetRecord>;
  /** Lowercased-title lookup for the case-insensitive fallback. */
  byLowerTitle: Map<string, WikiTargetRecord>;
}

function isEscaped(source: string, index: number): boolean {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && source[i] === '\\'; i -= 1) {
    backslashes += 1;
  }
  return backslashes % 2 === 1;
}

/** Splits `Target|Label` on the first pipe and trims both halves. */
function splitReference(inner: string): { target: string; label?: string } {
  const pipe = inner.indexOf('|');
  if (pipe === -1) {
    const target = inner.trim();
    return { target };
  }
  const target = inner.slice(0, pipe).trim();
  const label = inner.slice(pipe + 1).trim();
  return label === '' ? { target } : { target, label };
}

/**
 * Tokenizes content into plain-text runs and wiki references, in source
 * order. Duplicate references are preserved here; `parseWikiReferences`
 * de-duplicates for link persistence.
 */
export function tokenizeWikiLinks(content: string): WikiToken[] {
  const tokens: WikiToken[] = [];
  let textStart = 0;
  let i = 0;

  const pushText = (end: number): void => {
    if (end > textStart) {
      tokens.push({
        kind: 'text',
        text: content.slice(textStart, end),
        start: textStart,
        end,
      });
    }
  };

  while (i < content.length - 1) {
    if (content[i] !== '[' || content[i + 1] !== '[') {
      i += 1;
      continue;
    }
    if (isEscaped(content, i)) {
      i += 2;
      continue;
    }

    const close = content.indexOf(']]', i + 2);
    if (close === -1) break;

    const raw = content.slice(i, close + 2);
    const { target, label } = splitReference(content.slice(i + 2, close));
    if (!target) {
      i += 2;
      continue;
    }

    pushText(i);
    tokens.push({
      kind: 'wikiLink',
      target,
      ...(label !== undefined ? { label } : {}),
      start: i,
      end: close + 2,
      raw,
    });
    i = close + 2;
    textStart = i;
  }

  pushText(content.length);
  return tokens;
}

/**
 * Parses references for link persistence: source order, de-duplicated by
 * lowercased target (the previous Convex behaviour).
 */
export function parseWikiReferences(content: string): WikiReference[] {
  const references: WikiReference[] = [];
  const seen = new Set<string>();

  for (const token of tokenizeWikiLinks(content)) {
    if (token.kind !== 'wikiLink') continue;
    const key = token.target.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    references.push({
      target: token.target,
      ...(token.label !== undefined ? { label: token.label } : {}),
      start: token.start,
      end: token.end,
      raw: token.raw,
    });
  }

  return references;
}

/** Builds an in-memory index for one family's pages (or recipes). */
export function buildWikiTargetIndex(
  records: readonly WikiTargetRecord[],
): WikiTargetIndex {
  const index: WikiTargetIndex = {
    byId: new Map(),
    byTitle: new Map(),
    byLowerTitle: new Map(),
  };

  for (const record of records) {
    if (!index.byId.has(record.id)) index.byId.set(record.id, record);
    if (!index.byTitle.has(record.title)) {
      index.byTitle.set(record.title, record);
    }
    const lower = record.title.toLowerCase();
    if (!index.byLowerTitle.has(lower)) index.byLowerTitle.set(lower, record);
  }

  return index;
}

/**
 * Resolves a target the same way the Convex backend did:
 * 1. `page:<id>` / `recipe:<id>` (case-insensitive prefix) resolves by ID.
 * 2. An exact title match wins.
 * 3. Otherwise a case-insensitive title match.
 */
export function resolveWikiTarget(
  target: string,
  index: WikiTargetIndex,
): WikiTargetRecord | null {
  const trimmed = target.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  if (lower.startsWith(PAGE_ID_PREFIX) || lower.startsWith(RECIPE_ID_PREFIX)) {
    const isPageId = lower.startsWith(PAGE_ID_PREFIX);
    const record =
      index.byId.get(trimmed.slice(trimmed.indexOf(':') + 1).trim()) ?? null;
    if (!record) return null;
    // `page:` and `recipe:` are separate namespaces, as in the Convex backend.
    return isPageId === (record.type !== 'recipe') ? record : null;
  }

  return (
    index.byTitle.get(trimmed) ?? index.byLowerTitle.get(lower) ?? null
  );
}

/** Text a client renders for a reference: explicit label, else target. */
export function wikiReferenceDisplay(reference: WikiReference): string {
  return reference.label ?? reference.target;
}

/**
 * Rewrites resolved references to the stored canonical form
 * `[[page:<stable-id>|Display]]`, or `recipe:` for a recipe. Broken references and escaped brackets are
 * returned verbatim so creating a missing page still works.
 */
export function canonicalizeWikiReferences(
  content: string,
  index: WikiTargetIndex,
): string {
  const tokens = tokenizeWikiLinks(content);
  if (!tokens.some((token) => token.kind === 'wikiLink')) return content;

  let output = '';
  for (const token of tokens) {
    if (token.kind === 'text') {
      output += token.text;
      continue;
    }

    const resolved = resolveWikiTarget(token.target, index);
    if (!resolved) {
      output += token.raw;
      continue;
    }

    const label = (token.label ?? resolved.title).trim() || resolved.title;
    output += `[[${wikiTargetKey(resolved)}|${label}]]`;
  }

  return output;
}

/** The stored target: `page:<id>`, `recipe:<id>` or `item:<id>`. */
export function wikiTargetKey(record: Pick<WikiTargetRecord, 'id' | 'type'>): string {
  const prefix = { recipe: RECIPE_ID_PREFIX, [COMMON_ITEM]: COMMON_ITEM_PREFIX }[record.type];
  return `${prefix ?? PAGE_ID_PREFIX}${record.id}`;
}
