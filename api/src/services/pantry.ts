import { and, desc, eq } from 'drizzle-orm';
import {
  STARTER_PANTRY,
  type AddPantryItemInput,
  type PantryItem,
} from '@bluetape/core/contracts/pantry';
import { itemKey } from '@bluetape/core/items';
import type { Database } from '../db/client.js';
import { pantryItems } from '../db/schema.js';
import { AppError } from '../lib/errors.js';
import { requireActiveFamily } from './today.js';

const toPantryItem = (row: typeof pantryItems.$inferSelect): PantryItem => ({
  id: row.item,
  name: row.name,
  nameLocale: row.nameLocale,
});

/** What the family added, newest first, then what every family starts with. */
export async function listPantry(db: Database, userId: string): Promise<PantryItem[]> {
  const { familyId } = await requireActiveFamily(db, userId);
  const rows = await db
    .select()
    .from(pantryItems)
    .where(eq(pantryItems.familyId, familyId))
    .orderBy(desc(pantryItems.updatedAt));
  const changed = new Set(rows.map(({ item }) => item));
  return [
    ...rows.filter(({ atHome }) => atHome).map(toPantryItem),
    ...STARTER_PANTRY.filter(({ id }) => !changed.has(id)),
  ];
}

/** Anyone in the family can add to it. Something already there moves to the top. */
export async function addPantryItem(
  db: Database,
  userId: string,
  { name }: AddPantryItemInput,
): Promise<PantryItem> {
  const { familyId, profile } = await requireActiveFamily(db, userId);
  const written = name.trim();
  const item = itemKey(written);
  if (!item) throw new AppError(400, 'bad_request', 'Item name cannot be empty');
  const values = { name: written, nameLocale: profile.locale, atHome: true, updatedAt: Date.now() };
  const [saved] = await db
    .insert(pantryItems)
    .values({ familyId, item, ...values })
    .onConflictDoUpdate({ target: [pantryItems.familyId, pantryItems.item], set: values })
    .returning();
  return toPantryItem(saved!);
}

/** Anyone in the family can take something out. Doing that twice is no error. */
export async function removePantryItem(db: Database, userId: string, id: string): Promise<void> {
  const { familyId } = await requireActiveFamily(db, userId);
  const starter = STARTER_PANTRY.find((item) => item.id === id);
  if (!starter) {
    await db
      .delete(pantryItems)
      .where(and(eq(pantryItems.familyId, familyId), eq(pantryItems.item, id)));
    return;
  }
  // Without a row, it would count as at home again.
  const values = { atHome: false, updatedAt: Date.now() };
  await db
    .insert(pantryItems)
    .values({ familyId, item: id, name: starter.name, nameLocale: starter.nameLocale, ...values })
    .onConflictDoUpdate({ target: [pantryItems.familyId, pantryItems.item], set: values });
}
