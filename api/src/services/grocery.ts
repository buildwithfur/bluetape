import { randomUUID } from 'node:crypto';
import { and, asc, eq, gte, lt } from 'drizzle-orm';
import type {
  CreateGroceryItemInput,
  GroceryItem,
} from '@bluetape/core/contracts/grocery';
import { calendarDateSchema } from '@bluetape/core/contracts/today';
import type { Database } from '../db/client.js';
import { groceryItems } from '../db/schema.js';
import { AppError } from '../lib/errors.js';
import {
  assertFamily,
  requireMember,
  requireProfile,
} from './permissions.js';

type GroceryRow = typeof groceryItems.$inferSelect;

const SINGAPORE_OFFSET = '+08:00';
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * UTC instant bounds for a Singapore calendar date: `[start, end)`.
 * Lives here (not in `lib/date.ts`) because shopping is the only consumer in
 * this lane; the date still comes from the client and is never `new Date()`.
 */
function singaporeDayBounds(date: string): { start: number; end: number } {
  if (!calendarDateSchema.safeParse(date).success) {
    throw new AppError(
      400,
      'bad_request',
      'currentDate must be a real YYYY-MM-DD calendar date',
    );
  }
  const start = Date.parse(`${date}T00:00:00${SINGAPORE_OFFSET}`);
  return { start, end: start + DAY_MS };
}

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

function currentCount(row: GroceryRow): number {
  if (row.count !== null && Number.isFinite(row.count)) {
    return Math.max(1, Math.trunc(row.count));
  }
  const legacy = Number.parseInt(row.quantity ?? '', 10);
  return Number.isFinite(legacy) && legacy > 0 ? legacy : 1;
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

/** Pending items only; the count never drops below 1. */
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
      count: Math.max(1, currentCount(existing) + delta),
      quantity: null,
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

/** Hard delete: the creator or a family admin/owner. */
export async function removeGroceryItem(
  db: Database,
  userId: string,
  familyId: string,
  itemId: string,
): Promise<void> {
  const existing = await loadItem(db, familyId, itemId);
  const member = await requireMember(db, familyId, userId);

  const canDelete =
    existing.addedBy === userId ||
    member.role === 'owner' ||
    member.role === 'admin';
  if (!canDelete) {
    throw new AppError(
      403,
      'forbidden',
      'Only the item creator or a family admin can delete this item',
    );
  }

  await db.delete(groceryItems).where(eq(groceryItems.id, itemId));
}
