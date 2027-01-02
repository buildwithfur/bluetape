/**
 * Asks real models for a full week of lunches and dinners, and prints how long
 * each took and what it got wrong. Makes two to six paid calls per model.
 *
 *   OPENROUTER_API_KEY=... npx tsx api/scripts/try-meal-suggestions.ts [model...]
 */
import { MEALS } from '@bluetape/core/contracts/meals';
import { addCalendarDays, singaporeToday } from '../src/lib/date.js';
import { completeJson } from '../src/lib/openrouter.js';
import {
  DEFAULT_MEALS_MODEL,
  dishKey,
  planWithinDiet,
  type PlanInput,
} from '../src/services/mealSuggestions.js';

const days = Array.from({ length: 7 }, (_, n) => addCalendarDays(singaporeToday(), n));
const meals = days.flatMap((date) => MEALS.slice(1, 3).map((meal) => ({ date, meal })));
const input: PlanInput = {
  meals,
  locale: 'en',
  effort: 'low',
  cuisines: ['Indonesian', 'Chinese'],
  diet: ['No nuts', '1–3 years old'],
  useUp: ['Potatoes', 'Eggs'],
  planned: ['Chicken curry', 'Fried rice'],
  kept: [],
  rejected: ['Nasi lemak'],
  saved: [{ title: 'Banana pancakes', ingredients: ['Bananas', 'Flour', 'Eggs'] }],
};

/** Named here so the check does not mark its own work. */
const NUT_DISHES =
  /peanut|cashew|almond|walnut|gado|satay|sate\b|pecel|karedok|ketoprak|lotek|kung pao|gong bao|dan dan|bumbu kacang|rujak|siomay|batagor|asinan|kacang(?! panjang)|candlenut|kemiri|soto ayam|bumbu kuning|kuning|rendang|semur|opor|lodeh|ungkep|suwir|pesmol/i;
const PLAIN_STAPLE = /^(steamed |plain |boiled |white |jasmine |brown )*(rice|noodles)$|^nasi putih$/i;
const FRIED_RICE = /fried rice|nasi goreng/i;

const models = process.argv.slice(2);
for (const model of models.length > 0 ? models : [DEFAULT_MEALS_MODEL]) {
  const started = Date.now();
  try {
    let calls = 0;
    let dollars = 0;
    const failedTries: string[] = [];
    const counting: typeof fetch = async (...args) => {
      const response = await fetch(...args);
      const reply = (await response.clone().json()) as { usage?: { cost?: number } };
      dollars += reply.usage?.cost ?? 0;
      return response;
    };
    const { dishes, broken } = await planWithinDiet(
      { ...input, model },
      {
        complete: (request, options) => {
          calls += 1;
          return completeJson(request, { ...options, fetchImpl: counting });
        },
        onFailedTry: (code) => failedTries.push(code),
      },
    );

    const inSlot = (slot: number) => dishes.filter((dish) => dish.slot === slot);
    const using = (word: RegExp) => dishes.filter((dish) => word.test(JSON.stringify(dish)));
    const namesOf = (list: typeof dishes) => list.map(({ slot, name }) => `${slot}: ${name}`);
    console.log({
      model,
      seconds: (Date.now() - started) / 1000,
      calls,
      dollars,
      failedTries,
      brokeDiet: broken.map(({ slot, name, breaks }) => `${slot}: ${name} (${breaks.entry}: ${breaks.because})`),
      nutDishesLeft: namesOf(dishes.filter((dish) => NUT_DISHES.test(JSON.stringify(dish)))),
      emptyMeals: meals.filter((_, index) => inSlot(index + 1).length === 0).length,
      mealsWithoutSide: meals.filter(
        (_, index) => inSlot(index + 1).filter(({ name }) => !PLAIN_STAPLE.test(name)).length === 1,
      ).length,
      repeats: namesOf(
        dishes.filter(({ name }, index) =>
          dishes.slice(0, index).some((other) => dishKey(other.name) === dishKey(name)),
        ),
      ),
      friedRiceAgain: namesOf(dishes.filter(({ name }) => FRIED_RICE.test(name))),
      withPotato: namesOf(using(/potato/i)),
      withEgg: namesOf(using(/\beggs?\b/i)),
      dishes: namesOf(dishes),
    });
  } catch (error) {
    console.log({ model, seconds: (Date.now() - started) / 1000, error: String(error) });
  }
}
