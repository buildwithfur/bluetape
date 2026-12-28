import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { GroceryItem } from '@bluetape/core/contracts/grocery';
import { groceryItems } from '../src/db/schema.js';
import { addCalendarDays, singaporeDayBounds, singaporeToday } from '../src/lib/date.js';
import { createGroceryRoutes } from '../src/routes/grocery.js';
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
const otherMemberId = 'l3_other_shopper';

beforeAll(async () => {
  testDb = await createTestDatabase();
  app = createTestApp((routes) => {
    routes.route('/grocery-items', createGroceryRoutes(testDb.db));
  });
});

beforeEach(async () => {
  await testDb.reset();
  seed = await seedFamily(testDb.db);
  await addPlainMember(testDb.db, seed.familyId, otherMemberId);
});

afterAll(async () => {
  await testDb.close();
});

async function addItem(
  userId: string,
  body: Record<string, unknown>,
): Promise<GroceryItem> {
  const response = await request(app, 'POST', '/grocery-items', userId, body);
  expect(response.status).toBe(201);
  return bodyOf<GroceryItem>(response);
}

describe('grocery creation and counts', () => {
  it('defaults the count to 1 and never lets it drop below 1', async () => {
    const item = await addItem(seed.memberId, { name: 'Milk' });
    expect(item.count).toBe(1);
    expect(item.status).toBe('pending');
    expect(item.addedBy).toBe(seed.memberId);

    const down = await request(
      app,
      'POST',
      `/grocery-items/${item.id}/count`,
      seed.memberId,
      { delta: -1 },
    );
    expect((await bodyOf<GroceryItem>(down)).count).toBe(1);

    const up = await request(
      app,
      'POST',
      `/grocery-items/${item.id}/count`,
      seed.memberId,
      { delta: 1 },
    );
    expect((await bodyOf<GroceryItem>(up)).count).toBe(2);

    const five = await addItem(seed.memberId, { name: 'Eggs', count: 5 });
    expect(five.count).toBe(5);
  });

  it('counts from 1 beside a size from the first release, and keeps the size', async () => {
    const plusOne = async (quantity: string) => {
      const { id } = await addItem(seed.memberId, { name: `Item ${quantity}` });
      await testDb.db
        .update(groceryItems)
        .set({ count: null, quantity })
        .where(eq(groceryItems.id, id));
      const body = { delta: 1 };
      const response = await request(app, 'POST', `/grocery-items/${id}/count`, seed.memberId, body);
      const { count, quantity: size } = await bodyOf<GroceryItem>(response);
      return { count, size };
    };
    expect(await plusOne('500 g')).toEqual({ count: 2, size: '500 g' });
    expect(await plusOne('3')).toEqual({ count: 4, size: null });
    expect(await plusOne('999')).toEqual({ count: 999, size: null });
  });

  it('measures a linked name by what people read', async () => {
    const link = '[[recipe:0b1f8a52-7c1e-4d0e-9d56-0f3a6c1d2e3f|Chicken stew]]';
    const add = (name: string) =>
      request(app, 'POST', '/grocery-items', seed.memberId, { name });
    expect((await add(`${'a'.repeat(180)} ${link}`)).status).toBe(201);
    expect((await add(`${'a'.repeat(190)} ${link}`)).status).toBe(400);
  });

  it('rejects blank names and invalid count deltas', async () => {
    const blank = await request(app, 'POST', '/grocery-items', seed.memberId, {
      name: '  ',
    });
    expect(blank.status).toBe(400);

    const item = await addItem(seed.memberId, { name: 'Rice' });
    const badDelta = await request(
      app,
      'POST',
      `/grocery-items/${item.id}/count`,
      seed.memberId,
      { delta: 2 },
    );
    expect(badDelta.status).toBe(400);
  });
});

describe('grocery bought-today visibility', () => {
  it('keeps only rows bought within the current Singapore day', async () => {
    const today = singaporeToday();
    const { start } = singaporeDayBounds(today);

    const pending = await addItem(seed.memberId, { name: 'Pending' });
    const boughtToday = await addItem(seed.memberId, { name: 'Bought today' });
    const boughtYesterday = await addItem(seed.memberId, { name: 'Yesterday' });

    await request(
      app,
      'POST',
      `/grocery-items/${boughtToday.id}/bought`,
      seed.memberId,
    );
    await request(
      app,
      'POST',
      `/grocery-items/${boughtYesterday.id}/bought`,
      seed.memberId,
    );

    // Force the second row outside today's Singapore window.
    await testDb.db
      .update(groceryItems)
      .set({ boughtAt: start - 1 })
      .where(eq(groceryItems.id, boughtYesterday.id));

    const response = await request(
      app,
      'GET',
      `/grocery-items?currentDate=${today}`,
      seed.memberId,
    );
    expect(response.status).toBe(200);
    const rows = await bodyOf<GroceryItem[]>(response);
    const ids = rows.map((row) => row.id);

    expect(ids).toContain(pending.id);
    expect(ids).toContain(boughtToday.id);
    expect(ids).not.toContain(boughtYesterday.id);
    expect(rows.find((row) => row.id === boughtToday.id)?.status).toBe('bought');

    // A previous day's window must not include today's bought row either.
    const yesterday = addCalendarDays(today, -1);
    const previous = await request(
      app,
      'GET',
      `/grocery-items?currentDate=${yesterday}`,
      seed.memberId,
    );
    const previousRows = await bodyOf<GroceryItem[]>(previous);
    expect(previousRows.map((row) => row.id)).not.toContain(boughtToday.id);
  });

  it('unmarks a bought item back to pending', async () => {
    const item = await addItem(seed.memberId, { name: 'Bread' });
    const bought = await request(
      app,
      'POST',
      `/grocery-items/${item.id}/bought`,
      seed.memberId,
    );
    const boughtItem = await bodyOf<GroceryItem>(bought);
    expect(boughtItem.status).toBe('bought');
    expect(boughtItem.boughtAt).toBeTypeOf('number');
    expect(boughtItem.boughtBy).toBe(seed.memberId);

    const unbought = await request(
      app,
      'POST',
      `/grocery-items/${item.id}/unbought`,
      seed.memberId,
    );
    const pending = await bodyOf<GroceryItem>(unbought);
    expect(pending.status).toBe('pending');
    expect(pending.boughtAt).toBeNull();
    expect(pending.boughtBy).toBeNull();
  });

  it('rejects a currentDate that is not a real calendar date', async () => {
    for (const currentDate of ['2026-13-01', '2026-02-31', '06-11-2026']) {
      const response = await request(
        app,
        'GET',
        `/grocery-items?currentDate=${currentDate}`,
        seed.memberId,
      );
      expect(response.status).toBe(400);
    }
  });
});

describe('grocery delete permissions', () => {
  it('lets anyone delete what is bought, but not once it is unticked again', async () => {
    const item = await addItem(seed.memberId, { name: 'Bought by all' });
    const path = `/grocery-items/${item.id}`;
    await request(app, 'POST', `${path}/bought`, seed.memberId);
    await request(app, 'POST', `${path}/unbought`, seed.memberId);
    const late = `${path}?onlyBought=true`;
    expect((await request(app, 'DELETE', late, otherMemberId)).status).toBe(403);
    expect((await request(app, 'DELETE', late, seed.adminId)).status).toBe(409);
    await request(app, 'POST', `${path}/bought`, seed.memberId);
    expect((await request(app, 'DELETE', late, otherMemberId)).status).toBe(204);
  });

  it('lets the creator delete, blocks other members, and admits admins/owners', async () => {
    const own = await addItem(seed.memberId, { name: 'Own' });
    const ownDelete = await request(
      app,
      'DELETE',
      `/grocery-items/${own.id}`,
      seed.memberId,
    );
    expect(ownDelete.status).toBe(204);

    const foreign = await addItem(seed.memberId, { name: 'Not yours' });
    const otherDelete = await request(
      app,
      'DELETE',
      `/grocery-items/${foreign.id}`,
      otherMemberId,
    );
    expect(otherDelete.status).toBe(403);

    const adminDelete = await request(
      app,
      'DELETE',
      `/grocery-items/${foreign.id}`,
      seed.adminId,
    );
    expect(adminDelete.status).toBe(204);

    const ownerItem = await addItem(seed.memberId, { name: 'Owner deletes' });
    const ownerDelete = await request(
      app,
      'DELETE',
      `/grocery-items/${ownerItem.id}`,
      seed.ownerId,
    );
    expect(ownerDelete.status).toBe(204);
  });
});

describe('grocery family scoping', () => {
  it('returns 404 for every by-ID route from another family', async () => {
    const item = await addItem(seed.memberId, { name: 'Private' });

    const get = await request(
      app,
      'GET',
      `/grocery-items/${item.id}`,
      seed.outsiderId,
    );
    expect(get.status).toBe(404);

    for (const [path, body] of [
      [`/grocery-items/${item.id}/bought`, undefined],
      [`/grocery-items/${item.id}/unbought`, undefined],
      [`/grocery-items/${item.id}/count`, { delta: 1 }],
      [`/grocery-items/${item.id}`, undefined],
    ] as const) {
      const response = await request(
        app,
        path.endsWith('/count') ? 'POST' : path === `/grocery-items/${item.id}` ? 'DELETE' : 'POST',
        path,
        seed.outsiderId,
        body,
      );
      expect(response.status).toBe(404);
    }
  });
});
