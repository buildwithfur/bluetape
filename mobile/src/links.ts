import {
  COMMON_ITEM,
  tokenizeWikiLinks,
  wikiReferenceDisplay,
  wikiTargetKey,
} from '@bluetape/core/wiki';
import { commonItem } from '@bluetape/core/items';
import type { FamilyTarget } from './api';

export type LinkHref = {
  pathname: '/notes/[id]' | '/recipes/[id]' | '/things/[id]';
  params: { id: string };
};

const PAGES: Record<string, LinkHref['pathname']> = {
  recipe: '/recipes/[id]',
  [COMMON_ITEM]: '/things/[id]',
};

export const linkHref = ({ id, type }: Pick<FamilyTarget, 'id' | 'type'>): LinkHref => ({
  pathname: PAGES[type] ?? '/notes/[id]',
  params: { id },
});

/** What a link in family text stands for, or null when that is gone or not loaded yet. */
export function linkedThing(
  target: string,
  targets: FamilyTarget[] | undefined,
): FamilyTarget | null {
  const common = commonItem(/^item:\s*(.+)$/i.exec(target)?.[1] ?? '');
  if (common) return { id: common.id, title: common.names.en, type: COMMON_ITEM };
  const key = target.toLowerCase().replace(/^(page|recipe):\s*/, '$1:');
  return (
    targets?.find((row) => wikiTargetKey(row).toLowerCase() === key) ??
    targets?.find((row) => row.title.toLowerCase() === key) ??
    null
  );
}

export interface Linked {
  target: string;
  label: string;
}

/** The links in some texts, each target once. */
export function linksOf(...texts: Array<string | null>): Linked[] {
  const found = new Map<string, Linked>();
  for (const text of texts) {
    for (const token of tokenizeWikiLinks(text ?? '')) {
      if (token.kind === 'text' || found.has(token.target)) continue;
      found.set(token.target, { target: token.target, label: wikiReferenceDisplay(token) });
    }
  }
  return [...found.values()];
}
