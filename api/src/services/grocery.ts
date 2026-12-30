import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, gte, lt } from 'drizzle-orm';
import {
  groceryCount,
  grocerySize,
  MAX_GROCERY_COUNT,
  type CreateGroceryItemInput,
  type GroceryItem,
  type NewGroceryItem,
} from '@bluetape/core/contracts/grocery';
import { visibleText } from '@bluetape/core/wiki';
import type { Database } from '../db/client.js';
import { families, groceryItems } from '../db/schema.js';
import { singaporeDayBounds } from '../lib/date.js';
import { AppError } from '../lib/errors.js';
import {
  assertFamily,
  requireMember,
  requireProfile,
} from './permissions.js';

type GroceryRow = typeof groceryItems.$inferSelect;

const DAY_MS = 24 * 60 * 60 * 1000;
const RECENT_DAYS = 14;
const RECENT_LIMIT = 12;

function toGroceryItem(row: GroceryRow): GroceryItem {
  return {
    id: row.id,
    familyId: row.familyId,
    name: row.name,
    nameLocale: row.nameLocale,
    count: row.count,
    quantity: row.quantity,
    status: row.status as GroceryItem['status'],
    addedBy: row.addedBy,
    boughtAt: row.boughtAt,
    boughtBy: row.boughtBy,
    createdAt: row.createdAt,
  };
}

async function loadItem(
  db: Database,
  familyId: string,
  itemId: string,
): Promise<GroceryRow> {
  const [row] = await db
    .select()
    .from(groceryItems)
    .where(eq(groceryItems.id, itemId))
    .limit(1);
  if (!row) {
    throw new AppError(404, 'not_found', 'Grocery item not found');
  }
  assertFamily(row.familyId, familyId);
  return row;
}

/**
 * Pending rows plus rows bought on the current Singapore day, oldest first.
 * Bought rows stay visible through the day, then leave by date-scoped query.
 */
export async function listPendingGroceryItems(
  db: Database,
  userId: string,
  familyId: string,
  currentDate: string,
): Promise<GroceryItem[]> {
  await requireMember(db, familyId, userId);
  const { start, end } = singaporeDayBounds(currentDate);

  const [pending, bought] = await Promise.all([
    db
      .select()
      .from(groceryItems)
      .where(
        and(
          eq(groceryItems.familyId, familyId),
          eq(groceryItems.status, 'pending'),
        ),
      )
      .orderBy(asc(groceryItems.createdAt)),
    db
      .select()
      .from(groceryItems)
      .where(
        and(
          eq(groceryItems.familyId, familyId),
          eq(groceryItems.status, 'bought'),
          gte(groceryItems.boughtAt, start),
          lt(groceryItems.boughtAt, end),
        ),
      )
      .orderBy(asc(groceryItems.createdAt)),
  ]);

  return [...pending, ...bought]
    .sort((left, right) => left.createdAt - right.createdAt)
    .map(toGroceryItem);
}

export async function getGroceryItem(
  db: Database,
  userId: string,
  familyId: string,
  itemId: string,
): Promise<GroceryItem> {
  const row = await loadItem(db, familyId, itemId);
  await requireMember(db, familyId, userId);
  return toGroceryItem(row);
}

export async function addGroceryItem(
  db: Database,
  userId: string,
  familyId: string,
  input: CreateGroceryItemInput,
): Promise<GroceryItem> {
  await requireMember(db, familyId, userId);
  const profile = await requireProfile(db, userId);

  const name = input.name.trim();
  if (!name) {
    throw new AppError(400, 'bad_request', 'Item name cannot be empty');
  }

  const [created] = await db
    .insert(groceryItems)
    .values({
      id: randomUUID(),
      familyId,
      name,
      nameLocale: profile.locale,
      count: Math.max(1, Math.trunc(input.count ?? 1)),
      quantity: null,
      status: 'pending',
      addedBy: userId,
      boughtAt: null,
      boughtBy: null,
      createdAt: Date.now(),
    })
    .returning();

  return toGroceryItem(created);
}

const sameName = (name: string): string => visibleText(name).trim().toLowerCase();

/** The first with each key, without those in `skip`. */
function distinct<T>(rows: T[], keyOf: (row: T) => string, skip: string[] = []): T[] {
  const seen = new Set(skip);
  return rows.filter((row) => {
    const key = keyOf(row);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** 400 g and 1 kg of the same thing are both to be bought. */
const inSize = (name: string, size: string | null | undefined): string =>
  JSON.stringify([sameName(name), size?.trim().toLowerCase() || null]);

/**
 * Adds what is not already waiting to be bought in that size and returns the new
 * rows. The family row is locked, so two people adding the same list at once
 * cannot both find a name missing.
 */
export async function addGroceryItems(
  db: Database,
  userId: string,
  familyId: string,
  items: NewGroceryItem[],
): Promise<GroceryItem[]> {
  await requireMember(db, familyId, userId);
  const profile = await requireProfile(db, userId);

  return db.transaction(async (tx) => {
    await tx
      .select({ id: families.id })
      .from(families)
      .where(eq(families.id, familyId))
      .for('update');
    const pending = await tx
      .select()
      .from(groceryItems)
      .where(
        and(
          eq(groceryItems.familyId, familyId),
          eq(groceryItems.status, 'pending'),
        ),
      );
    const missing = distinct(
      items,
      ({ name, size }) => inSize(name, size),
      // Without a size, any size that is waiting will do.
      pending.flatMap(({ name, quantity, count }) => [
        inSize(name, grocerySize({ quantity, count })),
        inSize(name, null),
      ]),
    );
    if (missing.length === 0) return [];

    const now = Date.now();
    const created = await tx
      .insert(groceryItems)
      .values(
        missing.map(({ name, count, size }, index) => ({
          id: randomUUID(),
          familyId,
          name,
          nameLocale: profile.locale,
          count: count ?? 1,
          quantity: size ?? null,
          status: 'pending',
          addedBy: userId,
          createdAt: now + index,
        })),
      )
      .returning();
    return created.map(toGroceryItem);
  });
}

/** Names bought in the last two weeks, newest first. */
export async function listRecentlyBoughtNames(
  db: Database,
  userId: string,
  familyId: string,
): Promise<string[]> {
  await requireMember(db, familyId, userId);
  const rows = await db
    .select({ name: groceryItems.name })
    .from(groceryItems)
    .where(
      and(
        eq(groceryItems.familyId, familyId),
        eq(groceryItems.status, 'bought'),
        gte(groceryItems.boughtAt, Date.now() - RECENT_DAYS * DAY_MS),
      ),
    )
    .orderBy(desc(groceryItems.boughtAt));
  return distinct(
    rows.map((row) => row.name),
    sameName,
  ).slice(0, RECENT_LIMIT);
}

/** Pending items only; the count stays between 1 and 999. */
export async function adjustGroceryCount(
  db: Database,
  userId: string,
  familyId: string,
  itemId: string,
  delta: -1 | 1,
): Promise<GroceryItem> {
  const existing = await loadItem(db, familyId, itemId);
  await requireMember(db, familyId, userId);

  if (existing.status !== 'pending') {
    throw new AppError(
      409,
      'conflict',
      'Only pending grocery items can be changed',
    );
  }

  const [updated] = await db
    .update(groceryItems)
    .set({
      count: Math.min(MAX_GROCERY_COUNT, Math.max(1, groceryCount(existing) + delta)),
      quantity: grocerySize(existing),
    })
    .where(eq(groceryItems.id, itemId))
    .returning();

  return toGroceryItem(updated);
}

export async function markGroceryItemBought(
  db: Database,
  userId: string,
  familyId: string,
  itemId: string,
): Promise<GroceryItem> {
  const existing = await loadItem(db, familyId, itemId);
  await requireMember(db, familyId, userId);

  if (existing.status === 'bought') {
    throw new AppError(409, 'conflict', 'Item is already bought');
  }

  const [updated] = await db
    .update(groceryItems)
    .set({ status: 'bought', boughtAt: Date.now(), boughtBy: userId })
    .where(eq(groceryItems.id, itemId))
    .returning();

  return toGroceryItem(updated);
}

export async function unmarkGroceryItemBought(
  db: Database,
  userId: string,
  familyId: string,
  itemId: string,
): Promise<GroceryItem> {
  const existing = await loadItem(db, familyId, itemId);
  await requireMember(db, familyId, userId);

  if (existing.status !== 'bought') {
    throw new AppError(409, 'conflict', 'Item is not bought');
  }

  const [updated] = await db
    .update(groceryItems)
    .set({ status: 'pending', boughtAt: null, boughtBy: null })
    .where(eq(groceryItems.id, itemId))
    .returning();

  return toGroceryItem(updated);
}

/**
 * Hard delete. Bought items can go by anyone in the family; one still to buy only by whoever added
 * it, or an admin or owner. `onlyBought` keeps an item that was unticked in the meantime.
 */
export async function removeGroceryItem(
  db: Database,
  userId: string,
  familyId: string,
  itemId: string,
  { onlyBought = false }: { onlyBought?: boolean } = {},
): Promise<void> {
  const existing = await loadItem(db, familyId, itemId);
  const member = await requireMember(db, familyId, userId);
  const mayDeleteAny =
    existing.addedBy === userId || member.role === 'owner' || member.role === 'admin';

  // Checked in the delete itself, as another phone can untick the item at any time.
  const deleted = await db
    .delete(groceryItems)
    .where(
      and(
        eq(groceryItems.id, itemId),
        onlyBought || !mayDeleteAny ? eq(groceryItems.status, 'bought') : undefined,
      ),
    )
    .returning({ id: groceryItems.id });
  if (deleted.length > 0) return;

  if (!mayDeleteAny) {
    throw new AppError(
      403,
      'forbidden',
      'Only the item creator or a family admin can delete an item that is still to buy',
    );
  }
  throw new AppError(409, 'conflict', 'Item is not bought');
}
