import { and, asc, desc, eq, ilike, or } from 'drizzle-orm';
import type {
  RecipeSearchResult,
  SearchResponse,
} from '@bluetape/core/contracts/today';
import type { Database } from '../db/client.js';
import { pages, recipes, routines, tasks } from '../db/schema.js';
import {
  requireActiveFamily,
  toPageDto,
  toRoutineDto,
  toTaskDto,
} from './today.js';

/** Result caps keep the command palette fast on a large household archive. */
const PAGE_LIMIT = 50;
const TASK_LIMIT = 50;
const RECIPE_LIMIT = 25;

/**
 * Escapes ILIKE metacharacters so a user typing `%` or `_` searches for those
 * characters instead of matching everything. Postgres' default escape for
 * LIKE/ILIKE is a backslash.
 */
function containsPattern(query: string): string {
  return `%${query.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
}

function toRecipeSearchResult(
  row: typeof recipes.$inferSelect,
): RecipeSearchResult {
  return {
    id: row.id,
    title: row.title,
    status: row.status as RecipeSearchResult['status'],
    sourceDomain: row.sourceDomain,
    sourceName: row.sourceName,
    sourceImageStorageId: row.sourceImageStorageId,
    sourceImageUrl: row.sourceImageUrl,
    ingredientCount: row.ingredientCount,
    stepCount: row.stepCount,
    updatedAt: row.updatedAt,
  };
}

/**
 * Family-scoped search over notes/rules (title, content, location), pending
 * tasks and routines (title), and published recipes (title + search text). The
 * family comes from the caller's active membership, never from the request.
 */
export async function searchFamily(
  db: Database,
  userId: string,
  query: string,
): Promise<SearchResponse> {
  const q = query.trim();
  const { familyId, member } = await requireActiveFamily(db, userId);
  const pattern = containsPattern(q);

  const [pageRows, taskRows, recipeRows, routineRows] = await Promise.all([
    db
      .select()
      .from(pages)
      .where(
        and(
          eq(pages.familyId, familyId),
          or(
            ilike(pages.title, pattern),
            ilike(pages.content, pattern),
            ilike(pages.location, pattern),
          ),
        ),
      )
      .orderBy(desc(pages.updatedAt))
      .limit(PAGE_LIMIT),
    db
      .select()
      .from(tasks)
      .where(
        and(
          eq(tasks.familyId, familyId),
          eq(tasks.status, 'pending'),
          ilike(tasks.title, pattern),
        ),
      )
      .orderBy(desc(tasks.createdAt))
      .limit(TASK_LIMIT),
    db
      .select()
      .from(recipes)
      .where(
        and(
          eq(recipes.familyId, familyId),
          eq(recipes.status, 'published'),
          or(
            ilike(recipes.title, pattern),
            ilike(recipes.searchText, pattern),
          ),
        ),
      )
      .orderBy(desc(recipes.updatedAt))
      .limit(RECIPE_LIMIT),
    db
      .select()
      .from(routines)
      .where(
        and(
          eq(routines.familyId, familyId),
          // Only admins see paused routines, as in the routine list.
          member.role === 'user' ? eq(routines.isActive, true) : undefined,
          ilike(routines.title, pattern),
        ),
      )
      .orderBy(asc(routines.sortOrder))
      .limit(TASK_LIMIT),
  ]);

  const pageDtos = pageRows.map(toPageDto);

  return {
    query: q,
    items: pageDtos.filter((page) => page.type === 'item'),
    rules: pageDtos.filter((page) => page.type === 'rule'),
    recipes: recipeRows.map(toRecipeSearchResult),
    tasks: taskRows.map(toTaskDto),
    routines: routineRows.map(toRoutineDto),
  };
}
