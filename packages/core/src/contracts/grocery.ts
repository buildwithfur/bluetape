import { z } from 'zod';
import { linkedTextSchema } from './common.js';
import { calendarDateSchema, type GroceryItem } from './today.js';

/**
 * Shared shopping-list request/response contracts. Pending items stay until
 * bought; bought rows remain visible through the current Singapore day.
 */

export { groceryItemSchema, groceryItemStatusSchema } from './today.js';
export type { GroceryItem, GroceryItemStatus } from './today.js';

export const MAX_GROCERY_COUNT = 999;

type Amount = Pick<GroceryItem, 'count' | 'quantity'>;

const bareNumber = (quantity: string | null): number | null =>
  quantity && /^\s*\d+\s*$/.test(quantity) ? Number(quantity) : null;

/** How many to buy. Rows from the first release may hold the number as text. */
export function groceryCount({ count, quantity }: Amount): number {
  return Math.min(MAX_GROCERY_COUNT, Math.max(1, Math.trunc(count ?? bareNumber(quantity) ?? 1)));
}

/** The size from the first release, such as "500 g": what one of them is, not how many. */
export function grocerySize({ quantity }: Amount): string | null {
  return bareNumber(quantity) === null ? quantity?.trim() || null : null;
}

/** `GET /grocery-items?currentDate=` */
export const groceryListQuerySchema = z.object({
  currentDate: calendarDateSchema.optional(),
});

export type GroceryListQuery = z.infer<typeof groceryListQuerySchema>;

export const createGroceryItemSchema = z.object({
  name: linkedTextSchema(200).min(1),
  count: z.number().int().min(1).max(MAX_GROCERY_COUNT).optional(),
});

export type CreateGroceryItemInput = z.infer<typeof createGroceryItemSchema>;

/** `POST /grocery-items/batch`. Names already waiting to be bought are skipped. */
export const createGroceryItemsSchema = z.object({
  names: z.array(createGroceryItemSchema.shape.name).min(1).max(300),
});

export type CreateGroceryItemsInput = z.infer<typeof createGroceryItemsSchema>;

/** `POST /grocery-items/:id/count` */
export const adjustGroceryCountSchema = z.object({
  delta: z.union([z.literal(-1), z.literal(1)]),
});

export type AdjustGroceryCountInput = z.infer<
  typeof adjustGroceryCountSchema
>;
