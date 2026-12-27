/** Shared component-facing types.
 *
 * The document shapes now come from the web compatibility layer in
 * `src/data/hooks.ts` (API DTOs mapped to `_id`-shaped objects). Nothing here
 * imports Convex codegen.
 */
export type {
  Id,
  FamilyRole,
  PageDoc as Page,
  PageCatalogItem,
  RoutineDoc as Routine,
  TaskDoc as Task,
  GroceryItemDoc as GroceryItem,
  RecipeDoc as Recipe,
  RecipeIngredientDoc as RecipeIngredient,
  RecipeStepDoc as RecipeStep,
  RecipeImportJobDoc as RecipeImportJob,
} from '@/data/hooks'

export type Role = 'admin' | 'user'
export type PageType = 'item' | 'rule'
export type Frequency = 'daily' | 'weekdays' | 'weekly' | 'monthly'
export type WikiTargetType = PageType | 'recipe'

/** Render env passed to markdown-it for wiki-link resolution. */
export interface RenderEnv {
  targetMap?: Record<
    string,
    { id: string; type: WikiTargetType; slug?: string; title: string }
  >
}
