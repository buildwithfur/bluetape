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

export type DraftProblem = 'title' | 'ingredients' | 'steps' | 'partNames';

/** What stops this recipe from being saved, or null. */
export function draftProblem({ title, parts }: RecipeDraft): DraftProblem | null {
  const filled = (lines: string[]) => lines.some((line) => line.trim());
  if (!title.trim()) return 'title';
  if (!parts.some((part) => filled(part.ingredients))) return 'ingredients';
  if (!parts.some((part) => filled(part.steps))) return 'steps';
  const names = parts.map((part) => part.name.trim().toLowerCase()).filter(Boolean);
  return new Set(names).size < names.length ? 'partNames' : null;
}

/**
 * The recipe to save. Blank lines go, unnamed parts become one, and text nobody
 * changed is sent back exactly as it was, links included.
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

  const sections = new Map<string, RecipeSectionInput>();
  for (const part of draft.parts) {
    const name = part.name.trim();
    const section = sections.get(name) ?? { name, ingredients: [], steps: [] };
    section.ingredients.push(...lines(part.ingredients));
    section.steps.push(...lines(part.steps));
    sections.set(name, section);
  }

  return {
    title: written(draft.title),
    sections: [...sections.values()].filter(
      ({ name, ingredients, steps }) => name || ingredients.length || steps.length,
    ),
    notes: written(draft.notes) || null,
  };
}
