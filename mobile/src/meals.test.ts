import { describe, expect, it } from 'vitest';
import type { Meal, SuggestedDish } from '@bluetape/core/contracts/meals';
import {
  DEFAULT_CHOICES,
  dishesToSave,
  draftGaps,
  emptySlots,
  ingredientList,
  keptDishes,
  matchRecipes,
  parseChoices,
  refill,
  refillRequest,
  startDraft,
  toggleRemoved,
  withTag,
  type Draft,
} from './meals';

const MONDAY = '2026-12-28';
const TUESDAY = '2026-12-29';

const dish = (name: string, date = MONDAY, meal: Meal = 'dinner'): SuggestedDish => ({
  date,
  meal,
  name,
  recipe: null,
  ingredients: [],
});

let next = 0;
const newId = () => `id-${next++}`;

/** Removes the named dishes from the draft. */
const remove = (draft: Draft, ...names: string[]): Draft =>
  draft.dishes
    .filter((item) => names.includes(item.name))
    .reduce((current, item) => toggleRemoved(current, item.id), draft);

describe('emptySlots', () => {
  it('leaves out planned meals, past days and meals not asked for', () => {
    const slots = emptySlots(
      [dish('Satay', TUESDAY, 'lunch')],
      ['2026-12-27', MONDAY, TUESDAY],
      ['dinner', 'lunch'],
      MONDAY,
    );
    expect(slots).toEqual([
      { date: MONDAY, meal: 'lunch' },
      { date: MONDAY, meal: 'dinner' },
      { date: TUESDAY, meal: 'dinner' },
    ]);
  });
});

describe('ingredientList', () => {
  it('lists each line once', () => {
    expect(
      ingredientList([
        { ingredients: ['Garlic', 'Fish'] },
        { ingredients: ['garlic ', 'Kailan', ' '] },
      ]),
    ).toEqual(['Garlic', 'Fish', 'Kailan']);
  });
});

describe('reviewing a plan', () => {
  const slots = [
    { date: MONDAY, meal: 'dinner' as const },
    { date: TUESDAY, meal: 'dinner' as const },
  ];
  const draft = () =>
    startDraft(slots, [dish('Curry'), dish('Rice'), dish('Rendang', TUESDAY)], newId);

  it('has a gap where a meal lost a dish or got none', () => {
    expect(draftGaps(draft())).toEqual([]);
    expect(draftGaps(remove(draft(), 'Rice'))).toEqual([slots[0]]);
    expect(draftGaps(startDraft(slots, [dish('Curry')], newId))).toEqual([slots[1]]);
  });

  it('asks again only for the gaps, with everything turned down so far', () => {
    const first = remove(draft(), 'Curry');
    expect(refillRequest(first)).toEqual({
      meals: [{ ...slots[0], with: ['Rice'] }],
      kept: ['Rice', 'Rendang'],
      rejected: ['Curry'],
    });

    const second = remove(refill(first, [dish('Laksa')], newId), 'Laksa');
    expect(refillRequest(second).rejected?.sort()).toEqual(['Curry', 'Laksa']);
  });

  it('puts a new dish where the removed one was, and keeps it for undo when nothing came back', () => {
    const removed = remove(draft(), 'Curry');
    const names = (value: Draft) => value.dishes.map((item) => item.name);
    expect(names(refill(removed, [dish('Laksa')], newId))).toEqual([
      'Laksa', 'Rice', 'Rendang',
    ]);
    expect(names(refill(removed, [], newId))).toEqual(['Curry', 'Rice', 'Rendang']);
  });

  it('saves only what was kept, under the same IDs each time', () => {
    const recipe = { id: 'r1', imageFileId: null, imageUrl: null };
    const value = remove(
      startDraft(
        slots,
        [{ ...dish('Curry'), recipe, ingredients: ['1 chicken'] }, dish('Rice')],
        newId,
      ),
      'Rice',
    );
    const saved = dishesToSave(value);
    expect(saved.dishes).toEqual([
      {
        id: keptDishes(value)[0]?.id,
        date: MONDAY,
        meal: 'dinner',
        name: 'Curry',
        recipeId: 'r1',
        ingredients: [],
      },
    ]);
    expect(dishesToSave(value)).toEqual(saved);
  });
});

describe('matchRecipes', () => {
  const recipes = [{ title: 'Thai basil chicken' }, { title: 'Chicken curry' }, { title: 'Banana cake' }];
  it('puts the closest first and leaves out the rest', () => {
    expect(matchRecipes(recipes, 'chicken cur').map((r) => r.title)).toEqual([
      'Chicken curry',
      'Thai basil chicken',
    ]);
    expect(matchRecipes(recipes, ' ')).toEqual(recipes);
  });
  it('matches Burmese', () => {
    expect(matchRecipes([{ title: 'ကြက်သား ဟင်း' }], 'ကြက်သား')).toHaveLength(1);
  });
});

describe('saved choices', () => {
  it('falls back when they are missing or damaged', () => {
    for (const saved of [null, 'x', 'null', '[]', '{"meals":["brunch"],"effort":9}']) {
      expect(parseChoices(saved)).toEqual(DEFAULT_CHOICES);
    }
  });
  it('restores what was saved', () => {
    const choices = { meals: ['snacks' as const], cuisines: ['Thai'], diet: ['Halal'], effort: 'high' as const };
    expect(parseChoices(JSON.stringify(choices))).toEqual(choices);
  });
  it('adds a tag once', () => {
    expect(withTag(['Halal'], ' halal ')).toEqual(['Halal']);
    expect(withTag(['Halal'], ' No nuts')).toEqual(['Halal', 'No nuts']);
    expect(withTag([], '  ')).toEqual([]);
  });
});
