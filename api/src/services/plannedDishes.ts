import { and, asc, eq, gte, inArray, lte } from 'drizzle-orm';
import type {
  DateRange,
  Meal,
  PlannedDish,
  SaveDishesInput,
} from '@bluetape/core/contracts/meals';
import type { Database } from '../db/client.js';
import { plannedDishes, recipeIngredients, recipes } from '../db/schema.js';
import { AppError } from '../lib/errors.js';
import {
  assertFamily,
  requireAdmin,
  requireMember,
  requireProfile,
} from './permissions.js';

type DishRow = typeof plannedDishes.$inferSelect;
type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
type Executor = Database | Transaction;

export interface SavedRecipe {
  id: string;
  title: string;
  titleLocale: string | null;
  imageFileId: string | null;
  imageUrl: string | null;
}

export const savedRecipeColumns = {
  id: recipes.id,
  title: recipes.title,
  titleLocale: recipes.titleLocale,
  imageFileId: recipes.sourceImageStorageId,
  imageUrl: recipes.sourceImageUrl,
};

export const toDishRecipe = ({
  id,
  imageFileId,
  imageUrl,
}: SavedRecipe): NonNullable<PlannedDish['recipe']> => ({ id, imageFileId, imageUrl });

const distinct = (ids: Array<string | null | undefined>): string[] => [
  ...new Set(ids.filter((id): id is string => Boolean(id))),
];

/** Only a recipe that everyone in the family can open may be on the plan. */
async function requireSavedRecipes(
  db: Executor,
  familyId: string,
  ids: string[],
): Promise<Map<string, SavedRecipe>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select(savedRecipeColumns)
    .from(recipes)
    .where(
      and(
        eq(recipes.familyId, familyId),
        eq(recipes.status, 'published'),
        inArray(recipes.id, ids),
      ),
    );
  if (rows.length !== ids.length) {
    throw new AppError(400, 'bad_request', 'That recipe is not in this family');
  }
  return new Map(rows.map((row) => [row.id, row]));
}

/** Each recipe's ingredient lines, in the recipe's order. */
export async function ingredientsByRecipe(
  db: Executor,
  recipeIds: string[],
): Promise<Map<string, string[]>> {
  const lines = new Map<string, string[]>();
  if (recipeIds.length === 0) return lines;
  const rows = await db
    .select({ recipeId: recipeIngredients.recipeId, text: recipeIngredients.text })
    .from(recipeIngredients)
    .where(inArray(recipeIngredients.recipeId, recipeIds))
    .orderBy(asc(recipeIngredients.sortOrder));
  for (const { recipeId, text } of rows) {
    lines.set(recipeId, [...(lines.get(recipeId) ?? []), text]);
  }
  return lines;
}

async function toPlannedDishes(
  db: Executor,
  rows: DishRow[],
): Promise<PlannedDish[]> {
  const recipeIds = distinct(rows.map((row) => row.recipeId));
  const saved = new Map<string, SavedRecipe>();
  if (recipeIds.length > 0) {
    const found = await db
      .select(savedRecipeColumns)
      .from(recipes)
      .where(inArray(recipes.id, recipeIds));
    for (const recipe of found) saved.set(recipe.id, recipe);
  }
  const ingredients = await ingredientsByRecipe(db, recipeIds);

  return rows.map((row) => {
    const recipe = row.recipeId ? saved.get(row.recipeId) : undefined;
    return {
      id: row.id,
      familyId: row.familyId,
      date: row.date,
      meal: row.meal as Meal,
      name: row.name,
      nameLocale: row.nameLocale,
      recipe: recipe ? toDishRecipe(recipe) : null,
      ingredients: recipe ? (ingredients.get(recipe.id) ?? []) : row.ingredients,
      createdBy: row.createdBy,
      createdAt: row.createdAt,
    };
  });
}

const inRange = (familyId: string, { from, to }: DateRange) =>
  and(
    eq(plannedDishes.familyId, familyId),
    gte(plannedDishes.date, from),
    lte(plannedDishes.date, to),
  );

const inPlanOrder = [asc(plannedDishes.date), asc(plannedDishes.createdAt)];

export async function listPlannedDishes(
  db: Database,
  userId: string,
  familyId: string,
  range: DateRange,
): Promise<PlannedDish[]> {
  await requireMember(db, familyId, userId);
  const rows = await db
    .select()
    .from(plannedDishes)
    .where(inRange(familyId, range))
    .orderBy(...inPlanOrder);
  return toPlannedDishes(db, rows);
}

/**
 * Saves every dish or none. The client makes the IDs, so sending the same
 * dishes again after a lost reply returns the ones already saved.
 */
export async function savePlannedDishes(
  db: Database,
  userId: string,
  familyId: string,
  { dishes }: SaveDishesInput,
): Promise<PlannedDish[]> {
  await requireMember(db, familyId, userId);
  const profile = await requireProfile(db, userId);

  return db.transaction(async (tx) => {
    const saved = await requireSavedRecipes(
      tx,
      familyId,
      distinct(dishes.map((dish) => dish.recipeId)),
    );
    const now = Date.now();
    await tx
      .insert(plannedDishes)
      .values(
        dishes.map((dish, index) => {
          const recipe = dish.recipeId ? saved.get(dish.recipeId) : undefined;
          return {
            id: dish.id,
            familyId,
            date: dish.date,
            meal: dish.meal,
            name: dish.name,
            nameLocale:
              recipe?.title === dish.name ? recipe.titleLocale : profile.locale,
            recipeId: recipe?.id ?? null,
            ingredients: dish.ingredients ?? [],
            createdBy: userId,
            // Keeps the order the dishes were sent in.
            createdAt: now + index,
          };
        }),
      )
      .onConflictDoNothing();

    const ids = distinct(dishes.map((dish) => dish.id));
    const rows = await tx
      .select()
      .from(plannedDishes)
      .where(
        and(
          eq(plannedDishes.familyId, familyId),
          inArray(plannedDishes.id, ids),
        ),
      )
      .orderBy(...inPlanOrder);
    if (rows.length !== ids.length) {
      throw new AppError(409, 'conflict', 'A dish ID is already in use');
    }
    return toPlannedDishes(tx, rows);
  });
}

async function loadDish(
  db: Database,
  familyId: string,
  dishId: string,
): Promise<DishRow> {
  const [row] = await db
    .select()
    .from(plannedDishes)
    .where(eq(plannedDishes.id, dishId))
    .limit(1);
  if (!row) throw new AppError(404, 'not_found', 'Dish not found');
  assertFamily(row.familyId, familyId);
  return row;
}

export async function linkRecipe(
  db: Database,
  userId: string,
  familyId: string,
  dishId: string,
  recipeId: string,
): Promise<PlannedDish> {
  await requireMember(db, familyId, userId);
  await loadDish(db, familyId, dishId);
  await requireSavedRecipes(db, familyId, [recipeId]);

  const [updated] = await db
    .update(plannedDishes)
    .set({ recipeId })
    .where(eq(plannedDishes.id, dishId))
    .returning();
  if (!updated) throw new AppError(404, 'not_found', 'Dish not found');
  const [dish] = await toPlannedDishes(db, [updated]);
  return dish;
}

/** The person who added the dish, or a family admin/owner. */
export async function removePlannedDish(
  db: Database,
  userId: string,
  familyId: string,
  dishId: string,
): Promise<void> {
  const { role } = await requireMember(db, familyId, userId);
  const dish = await loadDish(db, familyId, dishId);
  if (dish.createdBy !== userId && role === 'user') {
    throw new AppError(
      403,
      'forbidden',
      'Only the person who added the dish or a family admin can remove it',
    );
  }
  await db.delete(plannedDishes).where(eq(plannedDishes.id, dishId));
}

export async function resetPlannedDishes(
  db: Database,
  userId: string,
  familyId: string,
  range: DateRange,
): Promise<void> {
  await requireAdmin(db, familyId, userId);
  await db.delete(plannedDishes).where(inRange(familyId, range));
}
