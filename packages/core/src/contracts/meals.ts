import { z } from 'zod';
import { idSchema, unixMsSchema } from './common.js';
import { calendarDateSchema } from './today.js';

/**
 * Meal planning contracts. A plan is only dishes on dates: suggestions stay on
 * the client until it saves them through the same call as a dish added by hand.
 */

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snacks'] as const;
export const mealSchema = z.enum(MEALS);
export type Meal = z.infer<typeof mealSchema>;

export const MEAL_LIMITS = {
  name: 200,
  ingredients: 40,
  ingredientLength: 200,
  /** Days in one read or reset. */
  days: 31,
  /** Meals in one suggestion request: a week of four. */
  suggestedMeals: 28,
  /** Kept or rejected names in one suggestion request. */
  names: 200,
  /** Dishes suggested for one meal. */
  dishesPerMeal: 5,
  /** Dishes in one save: the largest plan that can be suggested. */
  dishes: 140,
} as const;

const dishNameSchema = z.string().trim().min(1).max(MEAL_LIMITS.name);
const ingredientsSchema = z
  .array(z.string().trim().min(1).max(MEAL_LIMITS.ingredientLength))
  .max(MEAL_LIMITS.ingredients);

export const plannedDishSchema = z.object({
  id: idSchema,
  familyId: idSchema,
  date: calendarDateSchema,
  meal: mealSchema,
  name: z.string(),
  nameLocale: z.string().nullable(),
  /** The family's saved recipe for this dish. */
  recipe: z
    .object({
      id: idSchema,
      imageFileId: idSchema.nullable(),
      /** The source's own photo, which can stop working. */
      imageUrl: z.string().nullable(),
    })
    .nullable(),
  /** From the saved recipe when there is one, otherwise the dish's own list. */
  ingredients: z.array(z.string()),
  createdBy: idSchema.nullable(),
  createdAt: unixMsSchema,
});

export type PlannedDish = z.infer<typeof plannedDishSchema>;

/** `GET` and `DELETE /planned-dishes?from=&to=`, both days included. */
export const dateRangeSchema = z
  .object({ from: calendarDateSchema, to: calendarDateSchema })
  .refine(({ from, to }) => {
    const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
    return days >= 1 && days <= MEAL_LIMITS.days;
  }, `Expected 1 to ${MEAL_LIMITS.days} days`);

export type DateRange = z.infer<typeof dateRangeSchema>;

/** `POST /planned-dishes`. The client makes each ID, so a retry is harmless. */
export const saveDishesSchema = z.object({
  dishes: z
    .array(
      z.object({
        id: z.uuid(),
        date: calendarDateSchema,
        meal: mealSchema,
        name: dishNameSchema,
        recipeId: idSchema.nullable().optional(),
        ingredients: ingredientsSchema.optional(),
      }),
    )
    .min(1)
    .max(MEAL_LIMITS.dishes),
});

export type SaveDishesInput = z.infer<typeof saveDishesSchema>;

/** `PATCH /planned-dishes/:id` */
export const linkRecipeSchema = z.object({ recipeId: idSchema });
export type LinkRecipeInput = z.infer<typeof linkRecipeSchema>;

// ─── Suggestions ────────────────────────────────────────────────────

export const EFFORTS = ['low', 'medium', 'high'] as const;
export const effortSchema = z.enum(EFFORTS);
export type Effort = z.infer<typeof effortSchema>;

const tagsSchema = z.array(z.string().trim().min(1).max(60)).max(20);

/** `POST /meal-suggestions` */
export const suggestMealsSchema = z.object({
  /** The meals to fill. `with` holds the dishes a meal already has. */
  meals: z
    .array(
      z.object({
        date: calendarDateSchema,
        meal: mealSchema,
        with: z
          .array(dishNameSchema)
          .max(MEAL_LIMITS.dishesPerMeal)
          .optional(),
      }),
    )
    .min(1)
    .max(MEAL_LIMITS.suggestedMeals),
  cuisines: tagsSchema.default([]),
  diet: tagsSchema.default([]),
  effort: effortSchema.default('low'),
  useUp: tagsSchema.default([]),
  /** Dishes kept in the draft. A staple side such as rice may repeat. */
  kept: z.array(dishNameSchema).max(MEAL_LIMITS.names).default([]),
  /** Dishes turned down in the draft. These never come back. */
  rejected: z.array(dishNameSchema).max(MEAL_LIMITS.names).default([]),
});

export type SuggestMealsInput = z.input<typeof suggestMealsSchema>;
export type SuggestMealsRequest = z.output<typeof suggestMealsSchema>;

export const suggestedDishSchema = z.object({
  date: calendarDateSchema,
  meal: mealSchema,
  name: z.string(),
  recipe: plannedDishSchema.shape.recipe,
  ingredients: z.array(z.string()),
});

export type SuggestedDish = z.infer<typeof suggestedDishSchema>;
