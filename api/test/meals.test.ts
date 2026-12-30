import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  PlannedDish,
  SuggestedDish,
} from '@bluetape/core/contracts/meals';
import type { GroceryItem } from '@bluetape/core/contracts/grocery';
import { recipeIngredients, recipes, userProfiles } from '../src/db/schema.js';
import { featuresFor } from '../src/lib/features.js';
import { completeJson, FALLBACK_MODEL, ProviderError, type Complete } from '../src/lib/openrouter.js';
import { createGroceryRoutes } from '../src/routes/grocery.js';
import { createMealSuggestionRoutes } from '../src/routes/mealSuggestions.js';
import { createPlannedDishRoutes } from '../src/routes/plannedDishes.js';
import { DIET_CHECK_MODEL } from '../src/services/dietCheck.js';
import { dietGuide, knownBreak } from '../src/services/dietRules.js';
import { DEFAULT_MEALS_MODEL, dishKey, withCuisine, withUseUp } from '../src/services/mealSuggestions.js';
import { createTestDatabase, type TestDatabase } from './helpers/db.js';
import {
  bodyOf,
  createTestApp,
  request,
  seedFamily,
  type FamilySetup,
} from './helpers/domain.js';

const MONDAY = '2026-12-28';
const TUESDAY = '2026-12-29';
const WEEK = '?from=2026-12-28&to=2027-01-03';

let testDb: TestDatabase;
let app: ReturnType<typeof createTestApp>;
let seed: FamilySetup;
let complete: Complete;

beforeAll(async () => {
  process.env.FEATURE_MEAL_PLANS = 'everyone';
  testDb = await createTestDatabase();
  app = createTestApp((routes) => {
    routes.route('/planned-dishes', createPlannedDishRoutes(testDb.db));
    routes.route(
      '/meal-suggestions',
      createMealSuggestionRoutes(testDb.db, {
        complete: (...args) => complete(...args),
      }),
    );
    routes.route('/grocery-items', createGroceryRoutes(testDb.db));
  });
});

beforeEach(async () => {
  await testDb.reset();
  seed = await seedFamily(testDb.db);
});

afterAll(async () => {
  await testDb.close();
});

async function seedRecipe(
  familyId: string,
  title: string,
  ingredients: string[],
  status = 'published',
): Promise<string> {
  const id = randomUUID();
  await testDb.db.insert(recipes).values({
    id,
    familyId,
    title,
    titleLocale: 'en',
    status,
    sourceUrl: `https://food.example/${id}`,
    normalizedSourceUrl: `https://food.example/${id}`,
    sourceType: 'website',
    sourceDomain: 'food.example',
    searchText: title.toLowerCase(),
    ingredientCount: ingredients.length,
    stepCount: 0,
    createdAt: 1,
    updatedAt: 1,
  });
  if (ingredients.length > 0) {
    await testDb.db.insert(recipeIngredients).values(
      ingredients.map((text, sortOrder) => ({
        id: randomUUID(),
        familyId,
        recipeId: id,
        text,
        sortOrder,
      })),
    );
  }
  return id;
}

const dish = (name: string, extra: Record<string, unknown> = {}) => ({
  id: randomUUID(),
  date: MONDAY,
  meal: 'dinner',
  name,
  ...extra,
});

const save = (userId: string, dishes: unknown[]) =>
  request(app, 'POST', '/planned-dishes', userId, { dishes });

async function week(userId = seed.memberId): Promise<PlannedDish[]> {
  const response = await request(app, 'GET', `/planned-dishes${WEEK}`, userId);
  expect(response.status).toBe(200);
  return bodyOf<PlannedDish[]>(response);
}

const names = (dishes: Array<{ name: string }>) => dishes.map((d) => d.name);

describe('planned dishes', () => {
  it('returns the dishes in the range by date, in the order they were sent', async () => {
    await save(seed.memberId, [
      dish('Satay', { date: TUESDAY }),
      dish('Fish soup', { ingredients: ['Fish', 'Ginger'] }),
      dish('Kailan'),
      dish('Next week', { date: '2027-01-04' }),
    ]);

    const dishes = await week();
    expect(names(dishes)).toEqual(['Fish soup', 'Kailan', 'Satay']);
    expect(dishes[0]).toMatchObject({
      ingredients: ['Fish', 'Ginger'],
      recipe: null,
      createdBy: seed.memberId,
    });
  });

  it('adds nothing when the same save is sent again', async () => {
    const dishes = [dish('Fish soup'), dish('Kailan')];
    const first = await bodyOf<PlannedDish[]>(await save(seed.memberId, dishes));
    const again = await save(seed.memberId, dishes);

    expect(again.status).toBe(201);
    expect(await bodyOf(again)).toEqual(first);
    expect(await week()).toHaveLength(2);
  });

  it('saves none of the dishes when one is refused', async () => {
    const theirs = await seedRecipe(seed.outsiderFamilyId, 'Theirs', []);
    const draft = await seedRecipe(seed.familyId, 'Draft', [], 'draft');

    for (const recipeId of [theirs, draft, 'missing']) {
      const response = await save(seed.memberId, [
        dish('Kailan'),
        dish('Linked', { recipeId }),
      ]);
      expect(response.status).toBe(400);
    }
    expect(await week()).toEqual([]);
  });

  it('keeps families apart', async () => {
    const mine = dish('Fish soup');
    await save(seed.memberId, [mine]);

    expect(await week(seed.outsiderId)).toEqual([]);
    const path = `/planned-dishes/${mine.id}`;
    for (const response of [
      await request(app, 'DELETE', path, seed.outsiderId),
      await request(app, 'PATCH', path, seed.outsiderId, { recipeId: 'any' }),
    ]) {
      expect(response.status).toBe(404);
    }
    const reused = await save(seed.outsiderId, [dish('Other'), mine]);
    expect(reused.status).toBe(409);
    expect(await week(seed.outsiderId)).toEqual([]);

    await request(app, 'DELETE', `/planned-dishes${WEEK}`, seed.outsiderId);
    expect(names(await week())).toEqual(['Fish soup']);
  });

  it("shows a linked recipe's photo and ingredients in place of the dish's own", async () => {
    const recipeId = await seedRecipe(seed.familyId, 'Fish soup', [
      '1 batang fish',
      '2 slices ginger',
    ]);
    const imageUrl = 'https://photos.example/soup.jpg';
    await testDb.db.update(recipes).set({ sourceImageUrl: imageUrl });
    const planned = dish('Fish soup', { ingredients: ['Fish'] });
    await save(seed.memberId, [planned]);

    const linked = await request(
      app,
      'PATCH',
      `/planned-dishes/${planned.id}`,
      seed.memberId,
      { recipeId },
    );
    expect(await bodyOf(linked)).toMatchObject({
      recipe: { id: recipeId, imageFileId: null, imageUrl },
      ingredients: ['1 batang fish', '2 slices ginger'],
    });
  });

  it('keeps the dish and its own ingredients when its recipe is deleted', async () => {
    const recipeId = await seedRecipe(seed.familyId, 'Fish soup', ['1 batang fish']);
    await save(seed.memberId, [
      dish('Fish soup', { recipeId, ingredients: ['Fish'] }),
    ]);
    await testDb.db.delete(recipes);

    expect(await week()).toMatchObject([
      { name: 'Fish soup', recipe: null, ingredients: ['Fish'] },
    ]);
  });

  it('lets a member remove their own dish, and an admin remove any', async () => {
    const byOwner = dish('Satay');
    const byMember = dish('Kailan');
    await save(seed.ownerId, [byOwner]);
    await save(seed.memberId, [byMember]);
    const remove = async (userId: string, id: string) =>
      (await request(app, 'DELETE', `/planned-dishes/${id}`, userId)).status;

    expect(await remove(seed.memberId, byOwner.id)).toBe(403);
    expect(await remove(seed.memberId, byMember.id)).toBe(204);
    expect(await remove(seed.adminId, byOwner.id)).toBe(204);
    expect(await week()).toEqual([]);
  });

  it('resets only the given days, and only for an admin', async () => {
    await save(seed.memberId, [
      dish('Satay'),
      dish('Next week', { date: '2027-01-04' }),
    ]);
    const reset = async (userId: string) =>
      (await request(app, 'DELETE', `/planned-dishes${WEEK}`, userId)).status;

    expect(await reset(seed.memberId)).toBe(403);
    expect(await week()).toHaveLength(1);
    expect(await reset(seed.adminId)).toBe(204);
    expect(await week()).toEqual([]);
    const later = await request(
      app,
      'GET',
      '/planned-dishes?from=2027-01-04&to=2027-01-04',
      seed.memberId,
    );
    expect(await bodyOf(later)).toHaveLength(1);
  });

  it('rejects dates that do not exist and ranges that are too long or reversed', async () => {
    for (const query of [
      '',
      '?from=2026-02-30&to=2026-03-01',
      '?from=2026-12-29&to=2026-12-28',
      '?from=2026-01-01&to=2026-12-31',
    ]) {
      const read = await request(app, 'GET', `/planned-dishes${query}`, seed.ownerId);
      const reset = await request(app, 'DELETE', `/planned-dishes${query}`, seed.ownerId);
      expect([read.status, reset.status]).toEqual([400, 400]);
    }
  });
});

describe('meal suggestions', () => {
  const slots = [
    { date: MONDAY, meal: 'dinner' },
    { date: TUESDAY, meal: 'dinner' },
  ];
  const suggest = (body: Record<string, unknown> = {}, userId = seed.ownerId) =>
    request(app, 'POST', '/meal-suggestions', userId, { meals: slots, ...body });
  const replyWith = (dishes: unknown[]) => {
    complete = async () => JSON.stringify({ dishes });
  };

  it('sends nothing to the AI for someone who has not allowed it', async () => {
    let calls = 0;
    complete = async () => {
      calls += 1;
      return '{}';
    };
    await testDb.db
      .update(userProfiles)
      .set({ aiConsentAt: null })
      .where(eq(userProfiles.userId, seed.ownerId));

    const response = await suggest();
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: 'ai_consent_required' } });
    expect(calls).toBe(0);
  });

  it('puts each dish on its meal and saves nothing', async () => {
    replyWith([
      { slot: 2, name: 'Satay', recipe: null, ingredients: ['Chicken'] },
      { slot: 1, name: 'Kailan', ingredients: ['Kailan', 'Garlic'] },
    ]);
    const response = await suggest();
    expect(response.status).toBe(200);
    expect(await bodyOf<SuggestedDish[]>(response)).toEqual([
      { ...slots[0], name: 'Kailan', recipe: null, ingredients: ['Kailan', 'Garlic'] },
      { ...slots[1], name: 'Satay', recipe: null, ingredients: ['Chicken'] },
    ]);
    expect(await week()).toEqual([]);
  });

  it("uses the family's saved recipes, and never another family's", async () => {
    const recipeId = await seedRecipe(seed.familyId, 'Mum’s fish soup', ['Fish']);
    await seedRecipe(seed.outsiderFamilyId, 'Secret stew', []);
    await seedRecipe(seed.familyId, 'Half imported', [], 'draft');
    let sent: unknown;
    complete = async ({ input }) => {
      sent = input;
      return JSON.stringify({
        dishes: [
          { slot: 1, name: 'Fish soup', recipe: 1, ingredients: ['Wrong'] },
          { slot: 2, name: 'Stew', recipe: 2, ingredients: ['Beef'] },
        ],
      });
    };

    expect(await bodyOf(await suggest())).toMatchObject([
      { name: 'Mum’s fish soup', recipe: { id: recipeId }, ingredients: ['Fish'] },
      { name: 'Stew', recipe: null, ingredients: ['Beef'] },
    ]);
    expect(sent).toMatchObject({
      savedRecipes: [{ recipe: 1, title: 'Mum’s fish soup' }],
    });
  });

  it('tells the model what is planned, from two weeks before', async () => {
    await save(seed.memberId, [
      dish('Too long ago', { date: '2026-12-13' }),
      dish('Recent', { date: '2026-12-14' }),
      dish('This week', { date: TUESDAY, meal: 'lunch' }),
      dish('Later', { date: '2026-12-30' }),
    ]);
    let planned: string[] = [];
    complete = async ({ input }) => {
      planned = (input as { planned: string[] }).planned;
      return JSON.stringify({ dishes: [{ slot: 1, name: 'Satay' }] });
    };
    await suggest();
    expect(planned.sort()).toEqual(['Recent', 'This week']);
  });

  it('drops the unusable dishes and keeps the rest', async () => {
    replyWith([
      { slot: 1, name: 'Satay' },
      { slot: 9, name: 'No such meal' },
      { slot: 0, name: 'No such meal' },
      { slot: 2, name: '' },
      { slot: 2, name: 'kailan' },
      'nonsense',
      ...Array.from({ length: 10 }, (_, n) => ({ slot: 2, name: `Side ${n}` })),
    ]);
    const dishes = await bodyOf<SuggestedDish[]>(
      await suggest({ rejected: ['Kailan'] }),
    );
    expect(names(dishes)).toEqual([
      'Satay', 'Side 0', 'Side 1', 'Side 2', 'Side 3', 'Side 4',
    ]);
  });

  describe('with a diet', () => {
    /** Plans the same dishes each time, and answers each check with `check`. */
    const planThenCheck = (dishes: unknown[], check: () => string) => {
      const inputs: unknown[] = [];
      complete = async ({ input }) => {
        inputs.push(input);
        const planning = typeof input === 'object' && input !== null && 'slots' in input;
        return planning ? JSON.stringify({ dishes }) : check();
      };
      return inputs;
    };
    const plan = [
      { slot: 1, name: 'Fish soup', ingredients: ['Fish'] },
      { slot: 2, name: 'Gado-gado', ingredients: ['Tofu', 'Long beans'] },
      { slot: 2, name: 'Kailan', ingredients: ['Kailan'] },
    ];
    const verdicts = (...breaks: Array<string | null>) =>
      JSON.stringify({ dishes: breaks.map((entry, n) => ({ dish: n + 1, breaks: entry })) });
    const diet = ['No nuts'];

    it('leaves a whole meal empty when one of its dishes breaks the diet', async () => {
      // The second plan offers the same dishes, and its check wrongly passes them.
      let checks = 0;
      const inputs = planThenCheck(plan, () =>
        (checks += 1) === 1 ? verdicts(null, 'No nuts', null) : verdicts(null, null, null),
      );
      expect(names(await bodyOf<SuggestedDish[]>(await suggest({ diet })))).toEqual(['Fish soup']);
      expect(inputs[1]).toMatchObject({
        diet,
        dishes: [{ dish: 1, name: 'Fish soup' }, { dish: 2, name: 'Gado-gado' }, { dish: 3 }],
      });
    });

    it('plans a meal that broke the diet once more, without the dishes that broke it', async () => {
      const inputs: unknown[] = [];
      const replies = [
        JSON.stringify({ dishes: plan }),
        verdicts(null, 'No nuts', null),
        JSON.stringify({ dishes: [{ slot: 2, name: 'Omelette' }, { slot: 1, name: 'Not asked' }] }),
        verdicts(null),
      ];
      complete = async ({ input }) => replies[inputs.push(input) - 1]!;
      expect(await bodyOf(await suggest({ diet, rejected: ['Laksa'] }))).toMatchObject([
        { ...slots[0], name: 'Fish soup' },
        { ...slots[1], name: 'Omelette' },
      ]);
      expect(inputs[2]).toMatchObject({
        slots: [{ slot: 2 }],
        kept: ['Fish soup'],
        rejected: ['Laksa', 'Gado-gado'],
      });
    });

    it('keeps the meals that passed when the second try fails', async () => {
      let calls = 0;
      complete = async () => {
        calls += 1;
        if (calls > 2) throw new ProviderError('provider_timeout');
        return calls === 1 ? JSON.stringify({ dishes: plan }) : verdicts(null, 'No nuts', null);
      };
      expect(names(await bodyOf<SuggestedDish[]>(await suggest({ diet })))).toEqual(['Fish soup']);
    });

    it('tries an empty meal again after a bad reply', async () => {
      const inputs: unknown[] = [];
      const replies = [
        JSON.stringify({ dishes: plan }),
        verdicts(null, 'No nuts', null),
        'Sorry, here it is',
        JSON.stringify({ dishes: [{ slot: 2, name: 'Omelette' }] }),
        verdicts(null),
      ];
      complete = async ({ input }) => replies[inputs.push(input) - 1]!;
      expect(names(await bodyOf<SuggestedDish[]>(await suggest({ diet })))).toEqual([
        'Fish soup', 'Omelette',
      ]);
      expect((inputs[0] as { forbidden: string[] }).forbidden).toContain('gado gado');
    });

    it('treats a dish without a verdict as unsafe', async () => {
      planThenCheck(plan, () => verdicts(null));
      expect(names(await bodyOf<SuggestedDish[]>(await suggest({ diet })))).toEqual(['Fish soup']);
    });

    it('gives back nothing when the check fails or passes no dish', async () => {
      const checks = [
        () => 'All fine!',
        () => '{}',
        () => verdicts('No nuts', 'No nuts', 'No nuts'),
        () => {
          throw new ProviderError('provider_timeout');
        },
      ];
      for (const check of checks) {
        planThenCheck(plan, check);
        expect((await suggest({ diet })).status).toBe(502);
      }
    });

    it('checks a saved recipe by its real ingredients', async () => {
      await seedRecipe(seed.familyId, 'Mum’s noodles', ['Peanut butter']);
      const inputs = planThenCheck([{ slot: 1, name: 'Noodles', recipe: 1 }], () =>
        verdicts('No nuts'),
      );
      expect((await suggest({ diet })).status).toBe(502);
      expect(inputs[1]).toMatchObject({
        dishes: [{ name: 'Mum’s noodles', ingredients: ['Peanut butter'] }],
      });
    });
  });

  describe('when a dish repeats', () => {
    const twice = [
      { slot: 1, name: 'Chicken and potato stew' },
      { slot: 2, name: 'Potato and Chicken Stew' },
      { slot: 2, name: 'Kailan' },
    ];

    it('plans the later meal once more', async () => {
      const inputs: unknown[] = [];
      const replies = [twice, [{ slot: 2, name: 'Omelette' }]];
      complete = async ({ input }) =>
        JSON.stringify({ dishes: replies[inputs.push(input) - 1] });
      expect(names(await bodyOf<SuggestedDish[]>(await suggest({})))).toEqual([
        'Chicken and potato stew',
        'Omelette',
      ]);
      expect(inputs[1]).toMatchObject({ slots: [{ slot: 2 }] });
    });

    it('keeps the repeat when nothing better comes', async () => {
      let calls = 0;
      complete = async () => {
        calls += 1;
        if (calls > 1) throw new ProviderError('provider_timeout');
        return JSON.stringify({ dishes: twice });
      };
      expect(await bodyOf<SuggestedDish[]>(await suggest({}))).toHaveLength(3);
    });

    it('drops a repeat that the second check turns down', async () => {
      const verdicts = [
        [null, null, null],
        ['No nuts'],
        // The third check changes its mind, which doesn't clear the dish.
        [null],
      ];
      let checks = 0;
      complete = async ({ input }) =>
        'slots' in (input as object)
          ? JSON.stringify({ dishes: checks === 0 ? twice : [twice[1]] })
          : JSON.stringify({
              dishes: verdicts[checks++]!.map((breaks, n) => ({ dish: n + 1, breaks })),
            });
      const dishes = await bodyOf<SuggestedDish[]>(await suggest({ diet: ['No nuts'] }));
      expect(names(dishes)).toEqual(['Chicken and potato stew']);
    });
  });

  it('knows the plainest diet mistakes without asking a model', () => {
    const breaks = (name: string, diet: string, ingredients: string[] = []) =>
      knownBreak({ name, ingredients }, [diet])?.because ?? null;
    expect(breaks('Gado-Gado Jakarta', 'No nuts')).toBe('gado gado');
    expect(breaks('Kung Pao Chicken', 'Tanpa kacang')).toBe('kung pao');
    expect(breaks('Noodles', 'No nuts', ['Peanut butter'])).toBe('peanut');
    expect(breaks('Coconut soup with nutmeg', 'No nuts', ['Kacang panjang'])).toBeNull();
    expect(breaks('Sambal goreng kentang', '1–3 years old')).toBe('sambal');
    expect(breaks('Sambal goreng kentang', 'Usia 1–3 tahun')).toBe('sambal');
    expect(breaks('Sambal goreng kentang', 'အသက် ၁–၃ နှစ်')).toBe('sambal');
    expect(breaks('Twice-cooked pork', 'Not spicy')).toBe('twice cooked pork');
    expect(breaks('Sambal goreng kentang', '12 years old')).toBeNull();
    expect(breaks('Gado-gado', 'Halal')).toBeNull();
  });

  it('never calls a dish fine for one entry when another forbids it', () => {
    expect(dietGuide(['No nuts'])).toContain('otherwise: sop ayam, sayur bening, tumis kangkung');
    expect(dietGuide(['No nuts', 'Not spicy'])).toContain(
      'otherwise: sop ayam, sayur bening, ayam kecap',
    );
  });

  it('counts every fried rice as the same dish', () => {
    expect(dishKey('Nasi goreng mentega')).toBe(dishKey('Egg fried rice'));
    expect(dishKey('Potato and chicken stew')).toBe(dishKey('Chicken stew with potato'));
  });

  it('shares the cuisines out, so none gets every lunch', () => {
    const cuisines = (count: number, start = 0) =>
      withCuisine(Array.from({ length: count }, () => ({})), ['Indonesian', 'Chinese'], start).map(
        ({ cuisine }) => cuisine![0],
      );
    expect(cuisines(6).join('')).toBe('ICCIIC');
    expect(cuisines(1, 1).join('')).toBe('C');
    expect(withCuisine([{ slot: 1 }], [], 0)).toEqual([{ slot: 1 }]);
  });

  it('gives each thing to use up its own meal', () => {
    const week = Array.from({ length: 4 }, (_, slot) => ({ slot }));
    expect(withUseUp(week, ['Eggs', 'Potatoes'])).toEqual([
      { slot: 0, useUp: ['Eggs'] },
      { slot: 1 },
      { slot: 2, useUp: ['Potatoes'] },
      { slot: 3 },
    ]);
    expect(withUseUp(week.slice(0, 1), ['Eggs', 'Tofu'])).toEqual([
      { slot: 0, useUp: ['Eggs', 'Tofu'] },
    ]);
  });

  it('answers 502 when nothing usable came back', async () => {
    const failures: Complete[] = [
      async () => 'Sure! Here is your plan',
      async () => '{"menu":[]}',
      async () => '{"dishes":[]}',
      async () => {
        throw new ProviderError('provider_timeout');
      },
    ];
    for (const failure of failures) {
      complete = failure;
      expect((await suggest()).status).toBe(502);
    }
  });

  it('asks the fallback model when the main one fails or sends rubbish', async () => {
    const failures: Array<() => string> = [
      () => 'Sure! Here is your plan',
      () => {
        throw new ProviderError('provider_unavailable');
      },
    ];
    for (const failure of failures) {
      const models: string[] = [];
      complete = async ({ model }) => {
        models.push(model);
        return model === FALLBACK_MODEL
          ? JSON.stringify({
              dishes: [
                { slot: 1, name: 'Kailan' },
                { slot: 2, name: 'Tofu soup' },
              ],
            })
          : failure();
      };
      expect(names(await bodyOf<SuggestedDish[]>(await suggest()))).toEqual(['Kailan', 'Tofu soup']);
      expect(models).toEqual([DEFAULT_MEALS_MODEL, FALLBACK_MODEL]);
    }
  });

  it('never lets the fallback model judge a diet', async () => {
    const checkers: string[] = [];
    complete = async ({ model, system }) => {
      if (system.startsWith('You plan')) {
        return JSON.stringify({ dishes: [{ slot: 1, name: 'Kailan' }] });
      }
      checkers.push(model);
      throw new ProviderError('provider_unavailable');
    };
    expect((await suggest({ diet: ['No nuts'] })).status).toBe(502);
    expect(new Set(checkers)).toEqual(new Set([DIET_CHECK_MODEL]));
  });

  it('answers 501 when no key is set', async () => {
    complete = async () => {
      throw new ProviderError('provider_not_configured');
    };
    expect((await suggest()).status).toBe(501);
  });

  it('is off unless switched on for the person, and then never reaches the provider', async () => {
    let calls = 0;
    complete = async () => {
      calls += 1;
      return JSON.stringify({ dishes: [{ slot: 1, name: 'Satay' }] });
    };
    try {
      const on = () => featuresFor(seed.ownerId, seed.familyId);
      for (const people of ['', `someone,${seed.adminId}`]) {
        process.env.FEATURE_MEAL_PLANS = people;
        expect((await suggest()).status).toBe(403);
        expect(on()).toEqual([]);
      }
      expect(calls).toBe(0);
      process.env.FEATURE_MEAL_PLANS = `someone, ${seed.ownerId}`;
      expect((await suggest()).status).toBe(200);
      expect(on()).toEqual(['mealPlans']);
      process.env.FEATURE_MEAL_PLANS = seed.familyId;
      expect(on()).toEqual(['mealPlans']);
    } finally {
      process.env.FEATURE_MEAL_PLANS = 'everyone';
    }
  });

  it('is for admins, and never reaches the provider for anyone else', async () => {
    let calls = 0;
    complete = async () => {
      calls += 1;
      return '{}';
    };
    expect((await suggest({}, seed.memberId)).status).toBe(403);
    expect(calls).toBe(0);
  });
});

describe('OpenRouter call', () => {
  const call = {
    model: 'google/gemini-3.6-flash',
    reasoningEffort: 'none',
    temperature: 0,
    maxTokens: 1,
    timeoutMs: 30,
    system: '',
    input: {},
  } as const;
  const reply = (finish_reason: string, content: string) =>
    Response.json({ choices: [{ finish_reason, message: { content } }] });

  it('goes to no company that keeps the text', async () => {
    const sent: Array<Record<string, unknown>> = [];
    const fetchImpl: typeof fetch = async (_url, init) => {
      sent.push(JSON.parse(String(init?.body)));
      return reply('stop', '{}');
    };
    await completeJson(call, { apiKey: 'k', fetchImpl });
    expect(sent[0]?.provider).toEqual({ data_collection: 'deny', ignore: ['google-ai-studio'] });
  });

  it('returns only a finished reply', async () => {
    const run = (response: Response) =>
      completeJson(call, { apiKey: 'k', fetchImpl: async () => response });
    await expect(run(reply('stop', '{"a":1}'))).resolves.toBe('{"a":1}');
    await expect(run(reply('length', '{"a":'))).rejects.toMatchObject({
      code: 'provider_incomplete_response',
    });
    await expect(run(new Response('', { status: 429 }))).rejects.toMatchObject({
      code: 'provider_rate_limited',
    });
  });

  it('times out even when only the body stalls, and stops when cancelled', async () => {
    const stalled: typeof fetch = async (_url, init) => {
      const body = new ReadableStream({
        start(controller) {
          init?.signal?.addEventListener('abort', () =>
            controller.error(init.signal?.reason),
          );
        },
      });
      return new Response(body);
    };
    await expect(
      completeJson(call, { apiKey: 'k', fetchImpl: stalled }),
    ).rejects.toMatchObject({ code: 'provider_timeout' });

    const person = new AbortController();
    const cancelled = completeJson(
      { ...call, timeoutMs: 5_000 },
      { apiKey: 'k', fetchImpl: stalled, signal: person.signal },
    );
    setTimeout(() => person.abort(), 10);
    await expect(cancelled).rejects.toMatchObject({ code: 'provider_cancelled' });
  });
});

describe('ingredients to the shopping list', () => {
  const addAll = async (list: string[], userId = seed.memberId) =>
    bodyOf<GroceryItem[]>(
      await request(app, 'POST', '/grocery-items/batch', userId, { names: list }),
    );

  it('skips names that are already waiting, whatever their case', async () => {
    expect(names(await addAll(['Fish', 'Ginger', ' fish ']))).toEqual(['Fish', 'Ginger']);
    expect(names(await addAll(['GINGER', 'Garlic']))).toEqual(['Garlic']);
    expect(await addAll(['Fish', 'Ginger', 'Garlic'])).toEqual([]);
    expect(names(await addAll(['Fish'], seed.outsiderId))).toEqual(['Fish']);
  });

  it('keeps how many and what size, and skips only the same size', async () => {
    const add = async (items: object[]) =>
      bodyOf<GroceryItem[]>(
        await request(app, 'POST', '/grocery-items/batch', seed.memberId, { items }),
      );
    const fish = { name: 'Fish', size: '400 g' };
    expect(await add([fish, { name: 'Eggs', count: 6 }])).toMatchObject([
      { name: 'Fish', count: 1, quantity: '400 g' },
      { name: 'Eggs', count: 6, quantity: null },
    ]);
    expect(await add([fish, { name: 'Fish' }, { ...fish, size: '1 kg' }])).toMatchObject([
      { name: 'Fish', quantity: '1 kg' },
    ]);
  });

  it('adds one of each when two people add at once', async () => {
    const both = await Promise.all([
      addAll(['Fish', 'Ginger'], seed.memberId),
      addAll(['Ginger', 'Fish'], seed.ownerId),
    ]);
    expect(both.flat()).toHaveLength(2);
  });

  it('adds a bought item again, and lists it as recently bought', async () => {
    const [fish] = await addAll(['Fish']);
    await request(app, 'POST', `/grocery-items/${fish.id}/bought`, seed.memberId);
    expect(names(await addAll(['fish']))).toEqual(['fish']);

    const recent = (userId: string) =>
      request(app, 'GET', '/grocery-items/recent', userId).then(bodyOf);
    expect(await recent(seed.memberId)).toEqual(['Fish']);
    expect(await recent(seed.outsiderId)).toEqual([]);
  });
});
