/**
 * Compatibility aliases for components written against Convex codegen.
 *
 * The hook layer exposes doc-shaped DTOs; this module keeps the old
 * `Doc<'table'>` / `Id<'table'>` annotations compiling while the components are
 * migrated incrementally.
 */
import type {
  ApiKeyDoc,
  FamilyDetailDoc,
  FamilyMemberDoc,
  FamilySummaryDoc,
  GroceryItemDoc,
  PageDoc,
  ProfileDoc,
  RecipeDoc,
  RecipeImportJobDoc,
  RecipeIngredientDoc,
  RecipeStepDoc,
  RoutineCompletionDoc,
  RoutineDoc,
  TaskDoc,
  UserDoc,
} from '@/data/hooks'

export type { Id } from '@/data/hooks'

export type Doc<TTable extends string> = TTable extends 'users'
  ? UserDoc
  : TTable extends 'userProfiles'
    ? ProfileDoc
    : TTable extends 'families'
      ? FamilySummaryDoc | FamilyDetailDoc
      : TTable extends 'familyMembers'
        ? FamilyMemberDoc
        : TTable extends 'apiKeys'
          ? ApiKeyDoc
          : TTable extends 'pages'
            ? PageDoc
            : TTable extends 'routines'
              ? RoutineDoc
              : TTable extends 'routineCompletions'
                ? RoutineCompletionDoc
                : TTable extends 'tasks'
                  ? TaskDoc
                  : TTable extends 'groceryItems'
                    ? GroceryItemDoc
                    : TTable extends 'recipes'
                      ? RecipeDoc
                      : TTable extends 'recipeIngredients'
                        ? RecipeIngredientDoc
                        : TTable extends 'recipeSteps'
                          ? RecipeStepDoc
                          : TTable extends 'recipeImportJobs'
                            ? RecipeImportJobDoc
                            : never
