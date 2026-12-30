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

const MAX_BATCH = 300;

/**
 * `POST /grocery-items/batch`. What is already waiting to be bought, in the same size, is skipped.
 * `names` is what app version 1.0.0 sends.
 */
export const createGroceryItemsSchema = z.union([
  z.object({
    items: z
      .array(createGroceryItemSchema.extend({ size: z.string().trim().min(1).max(200).optional() }))
      .min(1)
      .max(MAX_BATCH),
  }),
  z
    .object({ names: z.array(createGroceryItemSchema.shape.name).min(1).max(MAX_BATCH) })
    .transform(({ names }) => ({ items: names.map((name) => ({ name })) })),
]);

/** One thing to buy: what it is, how many, and the size of one, such as "400 g". */
export type NewGroceryItem = CreateGroceryItemInput & { size?: string };

/** `POST /grocery-items/:id/count` */
export const adjustGroceryCountSchema = z.object({
  delta: z.union([z.literal(-1), z.literal(1)]),
});

export type AdjustGroceryCountInput = z.infer<
  typeof adjustGroceryCountSchema
>;
