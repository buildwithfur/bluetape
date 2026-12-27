import {
  EFFORTS,
  MEAL_LIMITS,
  MEALS,
  type Effort,
  type Meal,
  type PlannedDish,
  type SaveDishesInput,
  type SuggestedDish,
  type SuggestMealsInput,
} from '@bluetape/core/contracts/meals';

/** One meal on one day. */
export interface Slot {
  date: string;
  meal: Meal;
}

const sameSlot = (a: Slot, b: Slot): boolean => a.date === b.date && a.meal === b.meal;

export const dishesAt = <T extends Slot>(dishes: T[], slot: Slot): T[] =>
  dishes.filter((dish) => sameSlot(dish, slot));

/** Meals with nothing planned, from today on. Planning never touches the rest. */
export function emptySlots(
  dishes: Slot[],
  dates: string[],
  meals: readonly Meal[],
  today: string,
): Slot[] {
  return dates
    .filter((date) => date >= today)
    .flatMap((date) =>
      MEALS.filter((meal) => meals.includes(meal)).map((meal) => ({ date, meal })),
    )
    .filter((slot) => dishesAt(dishes, slot).length === 0);
}

/** What to buy for these dishes, each line once. */
export function ingredientList(dishes: Array<Pick<PlannedDish, 'ingredients'>>): string[] {
  const lines = new Map<string, string>();
  for (const line of dishes.flatMap((dish) => dish.ingredients)) {
    const text = line.trim();
    const key = text.toLowerCase();
    if (text && !lines.has(key)) lines.set(key, text);
  }
  return [...lines.values()];
}

// ─── A plan under review ───────────────────────────────────────────────

export interface DraftDish extends SuggestedDish {
  id: string;
  removed: boolean;
}

/** Lives on the phone until it is confirmed, so an unfinished plan changes nothing. */
export interface Draft {
  slots: Slot[];
  dishes: DraftDish[];
  /** Names turned down in rounds already regenerated. */
  rejected: string[];
}

const toDraftDishes = (dishes: SuggestedDish[], newId: () => string): DraftDish[] =>
  dishes.map((dish) => ({ ...dish, id: newId(), removed: false }));

export const startDraft = (
  slots: Slot[],
  dishes: SuggestedDish[],
  newId: () => string,
): Draft => ({ slots, dishes: toDraftDishes(dishes, newId), rejected: [] });

export const keptDishes = (draft: Draft): DraftDish[] =>
  draft.dishes.filter((dish) => !dish.removed);

export const toggleRemoved = (draft: Draft, id: string): Draft => ({
  ...draft,
  dishes: draft.dishes.map((dish) =>
    dish.id === id ? { ...dish, removed: !dish.removed } : dish,
  ),
});

/** Meals that got no dish or lost one. */
export const draftGaps = (draft: Draft): Slot[] =>
  draft.slots.filter((slot) => {
    const dishes = dishesAt(draft.dishes, slot);
    return dishes.length === 0 || dishes.some((dish) => dish.removed);
  });

const removedNames = (draft: Draft): string[] =>
  draft.dishes.filter((dish) => dish.removed).map((dish) => dish.name);

/** What to ask for when filling the gaps. */
export const refillRequest = (
  draft: Draft,
): Pick<SuggestMealsInput, 'meals' | 'kept' | 'rejected'> => ({
  meals: draftGaps(draft).map((slot) => ({
    ...slot,
    with: dishesAt(keptDishes(draft), slot).map((dish) => dish.name),
  })),
  kept: keptDishes(draft).map((dish) => dish.name),
  rejected: [...draft.rejected, ...removedNames(draft)].slice(-MEAL_LIMITS.names),
});

/**
 * Puts new dishes where the removed ones were, so a new main stays above its
 * side. A meal that got nothing keeps its removed dishes.
 */
export function refill(draft: Draft, dishes: SuggestedDish[], newId: () => string): Draft {
  const fresh = toDraftDishes(dishes, newId);
  const replaced = (dish: DraftDish) => dish.removed && dishesAt(fresh, dish).length > 0;
  return {
    ...draft,
    dishes: draft.slots.flatMap((slot) => {
      const current = dishesAt(draft.dishes, slot);
      const added = dishesAt(fresh, slot);
      const at = current.findIndex((dish) => dish.removed);
      const place = at === -1 ? current.length : at;
      return [...current.slice(0, place), ...added, ...current.slice(place)].filter(
        (dish) => !replaced(dish),
      );
    }),
    rejected: [...draft.rejected, ...draft.dishes.filter(replaced).map((dish) => dish.name)],
  };
}

export const dishesToSave = (draft: Draft): SaveDishesInput => ({
  dishes: keptDishes(draft).map(({ id, date, meal, name, recipe, ingredients }) => ({
    id,
    date,
    meal,
    name,
    recipeId: recipe?.id ?? null,
    // A saved recipe has its own list, which can be longer than a dish's.
    ingredients: recipe ? [] : ingredients,
  })),
});

// ─── Choosing a recipe ─────────────────────────────────────────────────

const words = (text: string): string[] =>
  text.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter((word) => word.length > 1);

/** Recipes that share a word with the text, closest first. No text gives them all. */
export function matchRecipes<T extends { title: string }>(recipes: T[], text: string): T[] {
  const wanted = words(text);
  if (wanted.length === 0) return recipes;
  return recipes
    .map((recipe) => {
      const title = words(recipe.title);
      const score = wanted.filter((word) => title.some((part) => part.startsWith(word))).length;
      return { recipe, score };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ recipe }) => recipe);
}

// ─── Last used choices ─────────────────────────────────────────────────

export interface PlanChoices {
  meals: Meal[];
  cuisines: string[];
  diet: string[];
  effort: Effort;
}

export const DEFAULT_CHOICES: PlanChoices = {
  meals: ['lunch', 'dinner'],
  cuisines: [],
  diet: [],
  effort: 'low',
};

/** Reads saved choices. Anything unreadable falls back to the default. */
export function parseChoices(saved: string | null): PlanChoices {
  let value: Partial<Record<keyof PlanChoices, unknown>> = {};
  try {
    value = (JSON.parse(saved ?? '{}') as typeof value | null) ?? {};
  } catch {
    // Not JSON: use the defaults.
  }
  const texts = (list: unknown): string[] =>
    Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string') : [];
  const meals = MEALS.filter((meal) => texts(value.meals).includes(meal));
  return {
    meals: meals.length > 0 ? meals : DEFAULT_CHOICES.meals,
    cuisines: texts(value.cuisines),
    diet: texts(value.diet),
    effort: EFFORTS.find((effort) => effort === value.effort) ?? DEFAULT_CHOICES.effort,
  };
}

/** The list with one more entry, unless it is blank or already there. */
export function withTag(tags: string[], text: string): string[] {
  const tag = text.trim();
  const known = tags.some((item) => item.toLowerCase() === tag.toLowerCase());
  return !tag || known ? tags : [...tags, tag];
}
