import { z } from 'zod';
import { linkedTextSchema, sgDateSchema, unixMsSchema } from './common.js';
import { MAX_GROCERY_COUNT } from './grocery.js';
import { itemPhotoSchema } from './itemPhotos.js';
import { pageTitleInputSchema } from './pages.js';
import { groceryItemSchema, pageSchema, routineSchema, taskSchema } from './today.js';

/**
 * `POST /bring`: what someone made on their phone before they had an account,
 * added to their family in one go. The rows keep the IDs the phone gave them, so
 * links between them still work and sending them again adds nothing twice. There
 * are no reminders without an account.
 */

const MAX_ROWS = 5_000;
/** The phone's own random IDs. Nothing else may name a row. */
const newId = { id: z.uuid() };

const broughtTaskSchema = taskSchema
  .omit({ familyId: true, assigneeId: true, createdBy: true, reminder: true })
  .extend({
    ...newId,
    title: linkedTextSchema(200).min(1),
    note: linkedTextSchema(4000).nullable(),
  });

const broughtRoutineSchema = routineSchema
  .omit({
    familyId: true,
    assigneeId: true,
    createdBy: true,
    reminder: true,
    dayOfWeek: true,
    pageId: true,
  })
  .extend({
    ...newId,
    title: linkedTextSchema(200).min(1),
    description: linkedTextSchema(4000).nullable(),
    daysOfWeek: z.array(z.number().int().min(0).max(6)).min(1).max(7).nullable(),
    dayOfMonth: z.number().int().min(1).max(31).nullable(),
    /** The days it was ticked. */
    doneOn: z.array(sgDateSchema).max(MAX_ROWS),
  });

const broughtGrocerySchema = groceryItemSchema
  .omit({ familyId: true, quantity: true, addedBy: true, boughtBy: true })
  .extend({
    ...newId,
    name: linkedTextSchema(200).min(1),
    count: z.number().int().min(1).max(MAX_GROCERY_COUNT),
  });

const broughtPageSchema = pageSchema
  .omit({ familyId: true, slug: true, createdBy: true, updatedBy: true })
  .extend({
    ...newId,
    title: pageTitleInputSchema,
    content: z.string().max(100_000),
    location: z.string().trim().max(500).nullable(),
    createdAt: unixMsSchema,
  });

export const bringSchema = z.object({
  tasks: z.array(broughtTaskSchema).max(MAX_ROWS),
  routines: z.array(broughtRoutineSchema).max(MAX_ROWS),
  shopping: z.array(broughtGrocerySchema).max(MAX_ROWS),
  /** Uploaded first. A thing the family has a photo of keeps the family's. */
  itemPhotos: z.array(itemPhotoSchema).max(MAX_ROWS),
  pages: z.array(broughtPageSchema).max(MAX_ROWS),
});

export type BringInput = z.infer<typeof bringSchema>;
