import type { RecipeSection, RecipeSectionInput } from '@bluetape/core/contracts/recipes';
import { plainText } from './text';

/** One part of a recipe being edited, such as "Sauce". Most recipes have one, unnamed. */
export interface DraftPart {
  name: string;
  ingredients: string[];
  steps: string[];
}

export interface RecipeDraft {
  title: string;
  parts: DraftPart[];
  notes: string;
}

type SavedPart = Pick<RecipeSection, 'name'> & {
  ingredients: Array<{ text: string }>;
  steps: Array<{ text: string }>;
};

export interface SavedRecipe {
  title: string;
  notes: string | null;
  sections: SavedPart[];
}

export const emptyPart = (): DraftPart => ({ name: '', ingredients: [''], steps: [''] });

/** A saved recipe as the form shows it: plain words, no link codes. */
export function draftOf({ title, notes, sections }: SavedRecipe): RecipeDraft {
  return {
    title: plainText(title),
    notes: plainText(notes ?? ''),
    parts:
      sections.length === 0
        ? [emptyPart()]
        : sections.map((section) => ({
            name: section.name,
            ingredients: section.ingredients.map(({ text }) => plainText(text)),
            steps: section.steps.map(({ text }) => plainText(text)),
          })),
  };
}

const hasWords = (lines: string[]) => lines.some((line) => line.trim());

export const partHasWords = ({ ingredients, steps }: DraftPart) =>
  hasWords([...ingredients, ...steps]);

/** What is wrong with a part's name. Only the first part can go without one. */
export function partNameProblem(parts: DraftPart[], index: number): 'missing' | 'taken' | null {
  const part = parts[index]!;
  if (!partHasWords(part)) return null;
  const nameOf = ({ name }: DraftPart) => name.trim().toLowerCase();
  if (!nameOf(part)) return index > 0 ? 'missing' : null;
  const taken = parts
    .slice(0, index)
    .some((other) => partHasWords(other) && nameOf(other) === nameOf(part));
  return taken ? 'taken' : null;
}

export type DraftProblem = 'title' | 'ingredients' | 'steps' | 'partNames';

/** What stops this recipe from being saved, or null. */
export function draftProblem({ title, parts }: RecipeDraft): DraftProblem | null {
  if (!title.trim()) return 'title';
  if (!parts.some((part) => hasWords(part.ingredients))) return 'ingredients';
  if (!parts.some((part) => hasWords(part.steps))) return 'steps';
  return parts.some((_, index) => partNameProblem(parts, index)) ? 'partNames' : null;
}

/**
 * The recipe to save. Blank lines and empty parts go, and text nobody changed is
 * sent back exactly as it was, links included.
 */
export function savedDraft(draft: RecipeDraft, before: SavedRecipe) {
  const texts = [
    before.title,
    before.notes ?? '',
    ...before.sections.flatMap(({ ingredients, steps }) =>
      [...ingredients, ...steps].map(({ text }) => text),
    ),
  ];
  const linked = new Map(
    texts.filter((text) => plainText(text) !== text).map((text) => [plainText(text), text]),
  );
  const written = (text: string) => linked.get(text) ?? text.trim();
  const lines = (values: string[]) => values.map(written).filter(Boolean);

  return {
    title: written(draft.title),
    sections: draft.parts.filter(partHasWords).map(
      (part): RecipeSectionInput => ({
        name: part.name.trim(),
        ingredients: lines(part.ingredients),
        steps: lines(part.steps),
      }),
    ),
    notes: written(draft.notes) || null,
  };
}
