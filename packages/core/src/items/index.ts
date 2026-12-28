import { visibleText } from '../wiki/authoring.js';
import { CATALOGUE } from './catalogue.js';

export interface CommonItem {
  /** Names the picture's files. */
  id: string;
  group: string;
  names: { en: string; id: string; my: string };
}

/** What a shopper adds without changing which thing it is. */
const PLAIN_WORDS =
  /\b(?:fresh|organic|big|large|small|medium|some|more|pack|packet|packets|packs|pkt|bag|bags|bottle|bottles|can|cans|tin|tins|box|boxes|tray|loaf|bunch|of|segar|besar|kecil|bungkus|botol|kaleng|buah|kg|g|gram|grams|ml|l|litre|liter|litres)\b/g;

/** The same for "2 Fresh Tomatoes" and "tomato". */
function matchKey(name: string): string {
  return visibleText(name)
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/\d+(?:[.,/]\d+)?\s*(?:kg|g|ml|l)?(?![\p{L}\p{M}])/gu, ' ')
    .replace(/[(),.]/g, ' ')
    .replace(PLAIN_WORDS, ' ')
    .trim()
    .split(/[\s-]+/)
    .map((word) =>
      word
        .replace(/(tomato|potato|mango|avocado)es$/, '$1')
        .replace(/([^aeiou])ies$/, '$1y')
        .replace(/([^s'])s$/, '$1'),
    )
    .join(' ');
}

export const commonItems: readonly CommonItem[] = Object.entries(CATALOGUE).flatMap(
  ([group, lines]) =>
    lines
      .trim()
      .split('\n')
      .map((line) => {
        const [en, id, my] = line.split('|').map((part) => part.trim()) as [string, string, string];
        const key = en
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
        return { id: key, group, names: { en, id, my } };
      }),
);

const byName = new Map<string, CommonItem>();
{
  const lines = Object.values(CATALOGUE).flatMap((group) => group.trim().split('\n'));
  // English, Indonesian, Burmese, then the looser names: the first to use a name keeps it.
  for (const column of [0, 1, 2, 3]) {
    lines.forEach((line, index) => {
      for (const name of line.split('|')[column]?.split(',') ?? []) {
        const key = matchKey(name);
        if (key && !byName.has(key)) byName.set(key, commonItems[index]!);
      }
    });
  }
}

/** The common item with this name in any of the app's languages, but never a near guess. */
export const commonItemNamed = (name: string): CommonItem | null =>
  byName.get(matchKey(name)) ?? null;

/**
 * One key for every way to write the same thing, so a photo the family took of its coconut milk
 * shows for "Santan" too.
 */
export const itemKey = (name: string): string => {
  const common = commonItemNamed(name);
  return common ? `item:${common.id}` : matchKey(name).slice(0, 200);
};

const byId = new Map(commonItems.map((item) => [item.id, item]));
export const commonItem = (id: string): CommonItem | null => byId.get(id) ?? null;
