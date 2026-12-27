import { z } from 'zod';
import { calendarDateSchema } from './today.js';

/**
 * Shared shopping-list request/response contracts. Pending items stay until
 * bought; bought rows remain visible through the current Singapore day.
 */

export { groceryItemSchema, groceryItemStatusSchema } from './today.js';
export type { GroceryItem, GroceryItemStatus } from './today.js';

/** `GET /grocery-items?currentDate=` */
export const groceryListQuerySchema = z.object({
  currentDate: calendarDateSchema.optional(),
});

export type GroceryListQuery = z.infer<typeof groceryListQuerySchema>;

export const createGroceryItemSchema = z.object({
  name: z.string().trim().min(1).max(200),
  count: z.number().int().min(1).max(999).optional(),
});

export type CreateGroceryItemInput = z.infer<typeof createGroceryItemSchema>;

/** `POST /grocery-items/:id/count` */
export const adjustGroceryCountSchema = z.object({
  delta: z.union([z.literal(-1), z.literal(1)]),
});

export type AdjustGroceryCountInput = z.infer<
  typeof adjustGroceryCountSchema
>;
