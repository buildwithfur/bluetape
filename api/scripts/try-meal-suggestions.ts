/**
 * Asks real models for a full week of lunches and dinners, and prints how long
 * each took and what it got wrong. Makes one paid call per model.
 *
 *   OPENROUTER_API_KEY=... npx tsx api/scripts/try-meal-suggestions.ts [model...]
 */
import { MEALS } from '@bluetape/core/contracts/meals';
import { addCalendarDays, singaporeToday } from '../src/lib/date.js';
import { completeJson } from '../src/lib/openrouter.js';
import {
  DEFAULT_MEALS_MODEL,
  mealsRequest,
  parseSuggestions,
} from '../src/services/mealSuggestions.js';

const days = Array.from({ length: 7 }, (_, n) => addCalendarDays(singaporeToday(), n));
const slots = days
  .flatMap((date) => MEALS.slice(1, 3).map((meal) => ({ date, meal })))
  .map((slot, index) => ({ slot: index + 1, ...slot }));
const rejected = ['Nasi lemak'];
const useUp = ['Potatoes', 'Eggs'];
const input = {
  slots,
  cuisines: ['Indonesian', 'Chinese'],
  diet: ['No nuts', '1–3 years old'],
  useUp,
  planned: ['Chicken curry', 'Fried rice'],
  kept: [],
  rejected,
  savedRecipes: [{ recipe: 1, title: 'Banana pancakes' }],
};

const models = process.argv.slice(2);
for (const model of models.length > 0 ? models : [DEFAULT_MEALS_MODEL]) {
  const started = Date.now();
  try {
    const reply = await completeJson(mealsRequest('low', 'en', input, model));
    const seconds = (Date.now() - started) / 1000;
    const dishes = parseSuggestions(reply, slots.length, rejected);
    const inSlot = (slot: number) => dishes.filter((dish) => dish.slot === slot).length;
    const text = JSON.stringify(dishes).toLowerCase();
    console.log({
      model,
      seconds,
      emptyMeals: slots.filter(({ slot }) => inSlot(slot) === 0).length,
      mealsWithoutSide: slots.filter(({ slot }) => inSlot(slot) === 1).length,
      repeatsPlanned: input.planned.filter((name) => text.includes(`"${name.toLowerCase()}"`)),
      dishesUsingUp: Object.fromEntries(
        useUp.map((item) => {
          const word = item.toLowerCase().replace(/(?<=o)es$|s$/, '');
          const uses = dishes.filter((dish) => JSON.stringify(dish).toLowerCase().includes(word));
          return [item, uses.length];
        }),
      ),
      mentionsNuts: /peanut|cashew|almond/.test(text),
      dishes: dishes.map((dish) => `${dish.slot}: ${dish.name}`),
    });
  } catch (error) {
    console.log({ model, seconds: (Date.now() - started) / 1000, error: String(error) });
  }
}
