import type { CommonItem } from '@bluetape/core/items';
import { ITEM_ICONS, type ItemIconName } from './itemIconDrawings';

const GROUPS: Record<string, ItemIconName> = {
  Vegetables: 'vegetables',
  Fruit: 'fruit',
  'Meat and eggs': 'meat',
  'Fish and seafood': 'fish',
  'Tofu and chilled': 'dairy-eggs',
  'Rice, noodles and bread': 'dry-goods',
  'Cooking and sauces': 'sauces-cans',
  'Spices and nuts': 'dry-goods',
  'Drinks and snacks': 'dry-goods',
  Cleaning: 'cleaning',
};

const list = (ids: string) => ids.trim().split(/\s+/);

/** Items that look like another category than the group they are listed in. */
export const EXCEPT: Partial<Record<ItemIconName, string[]>> = {
  beef: list(`
    beef-steak beef-cubes minced-beef beef-ribs
  `),
  'dairy-eggs': list(`
    quail-eggs salted-eggs
  `),
  vegetables: list(`
    firm-tofu silken-tofu fried-tofu-puffs tempeh frozen-peas frozen-mixed-vegetables
  `),
  'dry-goods': list(`
    frozen-paratha frozen-dumplings spring-roll-wrappers desiccated-coconut palm-sugar white-sugar
    brown-sugar salt chickpeas red-lentils kidney-beans mung-beans plain-flour self-raising-flour
    cornflour rice-flour baking-powder baking-soda yeast cocoa-powder chicken-stock-cubes
    curry-powder
  `),
  drinks: list(`
    ice-cubes drinking-water-bottles orange-juice apple-juice tea-bags ground-coffee
    instant-coffee chocolate-malt-drink-powder cola sparkling-water
  `),
  other: list(`
    aluminium-foil cling-film baking-paper zip-bags food-containers light-bulb aa-batteries
  `),
};

const byId = new Map(
  Object.entries(EXCEPT).flatMap(([icon, ids]) => ids.map((id) => [id, icon as ItemIconName])),
);

const isIcon = (id: string): id is ItemIconName => Object.hasOwn(ITEM_ICONS, id);

/** The drawing for a common item: its own, or its category's. Anything else gets `other`. */
export function itemIcon(item: CommonItem | null): ItemIconName {
  if (!item) return 'other';
  if (isIcon(item.id)) return item.id;
  return byId.get(item.id) ?? GROUPS[item.group] ?? 'other';
}
