import { z } from 'zod';
import { commonItem, commonTitle } from '../items/index.js';
import { linkedTextSchema } from './common.js';

/** Something the family keeps at home, so a recipe doesn't put it on the shopping list. */
export const pantryItemSchema = z.object({
  /** `itemKey` of the name, so one thing is there once in any language. */
  id: z.string(),
  name: z.string(),
  nameLocale: z.string().nullable(),
});

export type PantryItem = z.infer<typeof pantryItemSchema>;

/** `POST /pantry` */
export const addPantryItemSchema = z.object({
  name: linkedTextSchema(200).min(1),
});

export type AddPantryItemInput = z.infer<typeof addPantryItemSchema>;

/** At home in every family until it says otherwise. */
export const STARTER_PANTRY: readonly PantryItem[] = [
  'salt',
  'white-sugar',
  'black-pepper',
  'white-pepper',
  'cooking-oil',
  'light-soy-sauce',
].map((id) => ({ id: `item:${id}`, name: commonTitle(commonItem(id)!, 'en'), nameLocale: 'en' }));
