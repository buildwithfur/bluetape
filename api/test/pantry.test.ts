import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import type { PantryItem } from '@bluetape/core/contracts/pantry';
import { createPantryRoutes } from '../src/routes/pantry.js';
import { createTestDatabase, type TestDatabase } from './helpers/db.js';
import {
  addPlainMember,
  bodyOf,
  createTestApp,
  request,
  seedFamily,
  type FamilySetup,
} from './helpers/domain.js';

let testDb: TestDatabase;
let app: ReturnType<typeof createTestApp>;
let seed: FamilySetup;
const helper = 'pantry_helper';

beforeAll(async () => {
  testDb = await createTestDatabase();
  app = createTestApp((routes) => {
    routes.route('/pantry', createPantryRoutes(testDb.db));
  });
});

beforeEach(async () => {
  await testDb.reset();
  seed = await seedFamily(testDb.db);
  await addPlainMember(testDb.db, seed.familyId, helper);
});

afterAll(() => testDb.close());

const names = async (userId: string) =>
  (await bodyOf<PantryItem[]>(await request(app, 'GET', '/pantry', userId))).map(({ name }) => name);
const add = (userId: string, name: string) => request(app, 'POST', '/pantry', userId, { name });
const remove = (userId: string, id: string) =>
  request(app, 'DELETE', `/pantry/${encodeURIComponent(id)}`, userId);

const START = ['Salt', 'White sugar', 'Black pepper', 'White pepper', 'Cooking oil', 'Light soy sauce'];

it('starts with the usual staples', async () => {
  expect(await names(seed.ownerId)).toEqual(START);
});

it('keeps what anyone in the family adds, once in any language', async () => {
  expect((await add(helper, 'Rice')).status).toBe(201);
  await add(seed.ownerId, 'Garam');
  await add(seed.ownerId, 'Nenek’s spice / mix');
  expect(await names(helper)).toEqual(['Nenek’s spice / mix', 'Garam', 'Rice', ...START.slice(1)]);
});

it('remembers a staple the family took out, until it is added again', async () => {
  expect((await remove(helper, 'item:salt')).status).toBe(204);
  expect((await remove(helper, 'item:salt')).status).toBe(204);
  expect(await names(seed.ownerId)).toEqual(START.slice(1));
  await add(seed.ownerId, 'Salt');
  expect(await names(seed.ownerId)).toEqual(START);
});

it('takes out something the family added', async () => {
  const added = await bodyOf<PantryItem>(await add(helper, 'Nenek’s spice / mix'));
  await remove(seed.ownerId, added.id);
  expect(await names(helper)).toEqual(START);
});

it('keeps families apart', async () => {
  const other = await seedFamily(testDb.db, 'neighbours');
  await add(seed.ownerId, 'Rice');
  await remove(seed.ownerId, 'item:salt');
  expect(await names(other.ownerId)).toEqual(START);
});

it('refuses a blank name', async () => {
  expect((await add(seed.ownerId, '  ')).status).toBe(400);
});
