/**
 * Asks real models for a full week of lunches and dinners, and prints how long
 * each took and what it got wrong. Makes two paid calls per model.
 *
 *   OPENROUTER_API_KEY=... npx tsx api/scripts/try-meal-suggestions.ts [model...]
 */
import { MEALS } from '@bluetape/core/contracts/meals';
import { addCalendarDays, singaporeToday } from '../src/lib/date.js';
import { completeJson } from '../src/lib/openrouter.js';
import { passesDiet } from '../src/services/dietCheck.js';
import {
  DEFAULT_MEALS_MODEL,
  mealsRequest,
  parseSuggestions,
  withoutBrokenMeals,
  withUseUp,
} from '../src/services/mealSuggestions.js';

const days = Array.from({ length: 7 }, (_, n) => addCalendarDays(singaporeToday(), n));
const slots = days
  .flatMap((date) => MEALS.slice(1, 3).map((meal) => ({ date, meal })))
  .map((slot, index) => ({ slot: index + 1, ...slot }));
const rejected = ['Nasi lemak'];
const useUp = ['Potatoes', 'Eggs'];
const diet = ['No nuts', '1–3 years old'];
const input = {
  slots: withUseUp(slots, useUp),
  cuisines: ['Indonesian', 'Chinese'],
  diet,
  planned: ['Chicken curry', 'Fried rice'],
  kept: [],
  rejected,
  savedRecipes: [{ recipe: 1, title: 'Banana pancakes' }],
};

/** Named here so the check does not mark its own work. */
const NUT_DISHES =
  /peanut|cashew|almond|walnut|gado|satay|sate\b|pecel|karedok|ketoprak|lotek|kung pao|gong bao|dan dan|bumbu kacang|rujak|siomay|batagor|asinan|kacang/i;
const PLAIN_STAPLE = /^(steamed |plain |boiled |white |jasmine |brown )*(rice|noodles)$|^nasi putih$/i;
const FRIED_RICE = /fried rice|nasi goreng/i;

const models = process.argv.slice(2);
for (const model of models.length > 0 ? models : [DEFAULT_MEALS_MODEL]) {
  const started = Date.now();
  try {
    const reply = await completeJson(mealsRequest('low', 'en', input, model));
    const planSeconds = (Date.now() - started) / 1000;
    const planned = parseSuggestions(reply, slots.length, rejected);
    const passes = await passesDiet(planned, diet, model);
    const dishes = withoutBrokenMeals(planned, passes);

    const inSlot = (slot: number) => dishes.filter((dish) => dish.slot === slot);
    const using = (word: RegExp) => dishes.filter((dish) => word.test(JSON.stringify(dish)));
    const namesOf = (list: typeof dishes) => list.map(({ slot, name }) => `${slot}: ${name}`);
    console.log({
      model,
      planSeconds,
      totalSeconds: (Date.now() - started) / 1000,
      brokeDiet: namesOf(planned.filter((_, index) => !passes[index])),
      nutDishesLeft: namesOf(dishes.filter((dish) => NUT_DISHES.test(JSON.stringify(dish)))),
      emptyMeals: slots.filter(({ slot }) => inSlot(slot).length === 0).length,
      mealsWithoutSide: slots.filter(
        ({ slot }) => inSlot(slot).filter(({ name }) => !PLAIN_STAPLE.test(name)).length === 1,
      ).length,
      friedRiceAgain: namesOf(dishes.filter(({ name }) => FRIED_RICE.test(name))),
      withPotato: namesOf(using(/potato/i)),
      withEgg: namesOf(using(/\beggs?\b/i)),
      dishes: namesOf(dishes),
    });
  } catch (error) {
    console.log({ model, seconds: (Date.now() - started) / 1000, error: String(error) });
  }
}
