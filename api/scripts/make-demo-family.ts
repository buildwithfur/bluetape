/**
 * Fills a login with a made-up family, for store reviewers and screenshots.
 * Run it again to start over: it replaces the family it made before.
 *
 *   DATABASE_URL=... R2_...=... npx tsx api/scripts/make-demo-family.ts <user id>
 *
 * The AI question is left unanswered, so a reviewer sees it. Meal plans also
 * need the user id in FEATURE_MEAL_PLANS on the server.
 * Without the R2 variables the photos are left out.
 * Pictures: our own drawings; cat.jpg is CC0 (Stefan van der Walt, scikit-image).
 */
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { and, eq, inArray, like, ne } from 'drizzle-orm';
import { createDb } from '../src/db/client.js';
import {
  families,
  familyMembers,
  recipeIngredients,
  recipes,
  recipeSteps,
  userProfiles,
  users,
} from '../src/db/schema.js';
import { acceptInvite, createFamily, removeFamily } from '../src/services/families.js';
import { uploadFile } from '../src/services/files.js';
import { addGroceryItem, markGroceryItemBought } from '../src/services/grocery.js';
import { save as savePage } from '../src/services/pages.js';
import { savePlannedDishes } from '../src/services/plannedDishes.js';
import { createProfile } from '../src/services/profile.js';
import { createRoutine } from '../src/services/routines.js';
import { addTask } from '../src/services/tasks.js';
import { createR2StorageFromEnv } from '../src/storage/r2.js';

const FAMILY = 'Tan family';
const SITE = 'https://bluetape.indiego.io';
const DAY_MS = 86_400_000;
const PLANNED_DAYS = 21;

const [owner] = process.argv.slice(2);
const { DATABASE_URL } = process.env;
if (!DATABASE_URL) throw new Error('Set DATABASE_URL');
if (!owner) throw new Error('Give the user id of the login');

const { db, pool } = createDb(DATABASE_URL);
const storage = process.env.R2_BUCKET ? createR2StorageFromEnv(process.env) : undefined;

const day = (offset: number) =>
  new Date(Date.now() + offset * DAY_MS).toLocaleDateString('en-CA', {
    timeZone: 'Asia/Singapore',
  });

const RECIPES = [
  {
    photo: 'rice',
    title: 'Prawn fried rice',
    ingredients: [
      '3 cups cold cooked rice',
      '200 g prawns, peeled',
      '2 eggs',
      '1 carrot, diced',
      '1/2 cup peas',
      '2 cloves garlic, chopped',
      '2 tbsp soy sauce',
      '1 tbsp oil',
    ],
    steps: [
      'Heat the oil in a wide pan. Cook the prawns for 2 minutes and set them aside.',
      'Scramble the eggs in the same pan until just set. Set them aside too.',
      'Fry the garlic, carrot and peas for 3 minutes.',
      'Add the rice and press out the lumps. Fry for 4 minutes on high heat.',
      'Stir in the soy sauce, prawns and eggs. Serve hot.',
    ],
  },
  {
    photo: 'noodles',
    title: 'Tomato egg noodles',
    ingredients: [
      '300 g egg noodles',
      '4 tomatoes, cut in wedges',
      '4 eggs',
      '2 cloves garlic, sliced',
      '1 tbsp tomato paste',
      '1 tsp sugar',
      '2 spring onions, sliced',
    ],
    steps: [
      'Boil the noodles until just tender, then drain.',
      'Fry the garlic for 30 seconds. Add the tomatoes, tomato paste and sugar and cook for 6 minutes.',
      'Pour in 1 cup of water and simmer for 5 minutes.',
      'Fry the eggs in another pan.',
      'Mix the noodles into the sauce. Top with the eggs and spring onions.',
    ],
  },
  {
    photo: 'salmon',
    title: 'Baked salmon and potatoes',
    ingredients: [
      '4 salmon fillets',
      '500 g small potatoes, halved',
      '1 head broccoli',
      '1 lemon',
      '3 tbsp olive oil',
      '1 tsp salt',
    ],
    steps: [
      'Heat the oven to 200°C.',
      'Toss the potatoes with 2 tbsp of oil and the salt. Roast for 20 minutes.',
      'Add the broccoli and the salmon to the tray. Brush them with the rest of the oil.',
      'Bake for 12 to 15 minutes, until the salmon flakes.',
      'Squeeze half the lemon over the tray. Slice the other half to serve.',
    ],
  },
  {
    photo: 'soup',
    title: 'Pumpkin soup',
    ingredients: [
      '1 kg pumpkin, peeled and cubed',
      '1 onion, chopped',
      '2 cloves garlic',
      '3 cups vegetable stock',
      '1/2 cup cream',
      '1 tbsp butter',
      '4 slices bread',
    ],
    steps: [
      'Melt the butter and cook the onion and garlic for 5 minutes.',
      'Add the pumpkin and stock. Simmer for 20 minutes, until soft.',
      'Blend until smooth.',
      'Stir in the cream and warm it through. Serve with toasted bread.',
    ],
  },
  {
    photo: 'pancakes',
    title: 'Banana pancakes',
    ingredients: [
      '2 bananas',
      '2 eggs',
      '1 cup flour',
      '3/4 cup milk',
      '1 tsp baking powder',
      '1 tbsp butter',
      '1/2 cup blueberries',
    ],
    steps: [
      'Mash one banana. Mix it with the eggs and milk.',
      'Stir in the flour and baking powder until just mixed.',
      'Melt a little butter in a pan. Cook small pancakes for 2 minutes on each side.',
      'Slice the other banana. Serve on top with the blueberries.',
    ],
  },
] as const;

type Photo = (typeof RECIPES)[number]['photo'] | 'cat';

async function removeEarlierDemo(userId: string) {
  const mine = await db
    .select({ id: families.id, name: families.name })
    .from(familyMembers)
    .innerJoin(families, eq(families.id, familyMembers.familyId))
    .where(eq(familyMembers.userId, userId));
  for (const family of mine) {
    const others = await db
      .select({ userId: familyMembers.userId })
      .from(familyMembers)
      .where(and(eq(familyMembers.familyId, family.id), ne(familyMembers.userId, userId)));
    const made = others.length > 0 && others.every((member) => member.userId.startsWith('demo-'));
    if (family.name !== FAMILY || !made) {
      throw new Error('This login is in a family that this script did not make');
    }
    await removeFamily(db, storage, family.id, userId);
    await db.delete(users).where(
      and(
        like(users.id, 'demo-%'),
        inArray(
          users.id,
          others.map((member) => member.userId),
        ),
      ),
    );
  }
}

async function makePerson(id: string, displayName: string) {
  const now = Date.now();
  await db.insert(users).values({ id, createdAt: now }).onConflictDoNothing();
  const [existing] = await db.select().from(userProfiles).where(eq(userProfiles.userId, id));
  if (!existing) await createProfile(db, id, { displayName, locale: 'en' });
  await db
    .update(userProfiles)
    .set({ displayName, aiConsentAt: null, aiConsentVersion: null, ageConfirmedAt: now })
    .where(eq(userProfiles.userId, id));
}

async function addPhoto(userId: string, name: Photo): Promise<string | null> {
  if (!storage) return null;
  const bytes = await readFile(new URL(`./demo-photos/${name}.jpg`, import.meta.url));
  return (await uploadFile(db, storage, userId, 'image/jpeg', bytes)).fileId;
}

async function addRecipe(
  userId: string,
  familyId: string,
  { photo, title, ingredients, steps }: (typeof RECIPES)[number],
) {
  const id = randomUUID();
  const now = Date.now();
  const line = (text: string, sortOrder: number) => ({
    id: randomUUID(),
    familyId,
    recipeId: id,
    text,
    sourceLocale: 'en',
    sortOrder,
  });
  await db.insert(recipes).values({
    id,
    familyId,
    title,
    titleLocale: 'en',
    status: 'published',
    sourceUrl: SITE,
    normalizedSourceUrl: `${SITE}/#${photo}`,
    sourceType: 'website',
    sourceDomain: new URL(SITE).hostname,
    sourceName: 'Bluetape',
    sourceImageStorageId: await addPhoto(userId, photo),
    sourceLanguage: 'en',
    searchText: `${title}\n${ingredients.join('\n')}`.toLowerCase(),
    ingredientCount: ingredients.length,
    stepCount: steps.length,
    createdBy: userId,
    updatedBy: userId,
    createdAt: now,
    updatedAt: now,
    reviewedAt: now,
  });
  await db.insert(recipeIngredients).values(ingredients.map(line));
  await db.insert(recipeSteps).values(steps.map(line));
  return { id, title };
}

async function makeFamily(rachel: string) {
  await removeEarlierDemo(rachel);

  const run = randomUUID().slice(0, 8);
  const marcus = `demo-${run}-marcus`;
  const chloe = `demo-${run}-chloe`;
  const ethan = `demo-${run}-ethan`;
  await makePerson(rachel, 'Rachel');
  await makePerson(marcus, 'Marcus');
  await makePerson(chloe, 'Chloe');
  await makePerson(ethan, 'Ethan');

  const family = await createFamily(db, rachel, { name: FAMILY });
  if (!family.inviteToken) throw new Error('The family has no invite');
  for (const person of [marcus, chloe, ethan]) await acceptInvite(db, person, family.inviteToken);
  await db
    .update(familyMembers)
    .set({ role: 'admin' })
    .where(and(eq(familyMembers.familyId, family.id), eq(familyMembers.userId, marcus)));

  const saved = [];
  for (const recipe of RECIPES) saved.push(await addRecipe(rachel, family.id, recipe));
  const [rice, noodles, salmon, soup, pancakes] = saved;

  const daily = { frequency: 'daily' } as const;
  const weekly = (...daysOfWeek: number[]) => ({ frequency: 'weekly', daysOfWeek }) as const;
  const routines = [
    { ...daily, title: 'Feed Milo', assigneeId: chloe, timeOfDay: '07:30' },
    { ...daily, title: 'Cook dinner', assigneeId: rachel, timeOfDay: '18:00' },
    { ...daily, title: 'Wash the dishes', assigneeId: marcus },
    { ...daily, title: 'Pack school bag', assigneeId: ethan },
    { ...weekly(1, 4), title: 'Water the plants', assigneeId: ethan },
    { ...weekly(2, 5), title: 'Change the bed sheets', assigneeId: marcus },
    { ...weekly(3, 6), title: 'Vacuum the living room', assigneeId: chloe },
    { ...weekly(0), title: 'Plan the week', assigneeId: rachel },
    { frequency: 'monthly', dayOfMonth: 1, title: 'Clean the aircon filters', assigneeId: marcus },
  ] as const;
  for (const routine of routines) await createRoutine(db, rachel, family.id, { ...routine });

  const tasks = [
    { title: 'Buy a birthday present for Grandma', assigneeId: rachel, dueDate: day(0) },
    { title: 'Fix the bathroom light', assigneeId: marcus, dueDate: day(0) },
    { title: 'Return library books', assigneeId: ethan, dueDate: day(1) },
    { title: 'Collect the parcel', assigneeId: marcus, dueDate: day(2) },
    { title: 'Dentist', assigneeId: chloe, dueDate: day(4), timeOfDay: '15:30' },
    { title: 'Lunch at Grandma’s', assigneeId: rachel, dueDate: day(6), timeOfDay: '12:00' },
    { title: 'Book the swimming class', assigneeId: rachel, dueDate: day(9) },
  ];
  for (const task of tasks) await addTask(db, rachel, family.id, task);

  const shopping: [string, number?][] = [
    ['Milk', 2],
    ['Eggs'],
    ['Bananas', 6],
    ['Bread'],
    ['Tomatoes', 4],
    ['Broccoli'],
    ['Salmon', 4],
    ['Dish soap'],
  ];
  for (const [name, count] of shopping)
    await addGroceryItem(db, rachel, family.id, { name, count });
  const bought = await addGroceryItem(db, marcus, family.id, { name: 'Rice' });
  await markGroceryItemBought(db, marcus, family.id, bought.id);

  const milo = await addPhoto(rachel, 'cat');
  await savePage(db, rachel, {
    type: 'item',
    title: 'Milo’s food',
    content:
      '- One scoop in the morning, one at night\n- Fresh water every day\n- **No milk**\n\nVet: Dr Lee, open until 8 pm',
    location: 'Kitchen, bottom drawer',
    photoId: milo,
    thumbnailPhotoId: milo,
  });
  await savePage(db, rachel, {
    type: 'item',
    title: 'Washing machine',
    content: '- Towels: 60°C\n- School uniforms: 30°C, inside out\n- Clean the filter once a month',
    location: 'Service yard',
  });
  await savePage(db, rachel, {
    type: 'rule',
    title: 'No phones at dinner',
    content: '',
    pinnedToToday: true,
  });
  await savePage(db, rachel, {
    type: 'rule',
    title: 'Homework before games',
    content: 'Weekends are free.',
  });

  // No lunch from tomorrow on, so there is something to plan with AI.
  const dinners = [salmon, noodles, soup, rice];
  const dishes = Array.from({ length: PLANNED_DAYS }, (_, index) => {
    const date = day(index - 1);
    const breakfast = index % 2 === 1 ? pancakes : undefined;
    const lunch = dinners[(index + 2) % dinners.length];
    const dinner = dinners[index % dinners.length];
    return [
      { date, meal: 'breakfast' as const, dish: breakfast, name: 'Toast and eggs' },
      ...(index <= 1 ? [{ date, meal: 'lunch' as const, dish: lunch, name: '' }] : []),
      { date, meal: 'dinner' as const, dish: dinner, name: '' },
    ].map(({ dish, name, ...slot }) => ({
      ...slot,
      id: randomUUID(),
      name: dish?.title ?? name,
      recipeId: dish?.id,
    }));
  }).flat();
  await savePlannedDishes(db, rachel, family.id, { dishes });
}

try {
  await makeFamily(owner);
  console.log(`Made the ${FAMILY}${storage ? '' : ', without photos'}`);
} finally {
  await pool.end();
}
