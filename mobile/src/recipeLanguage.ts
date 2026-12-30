import type { RecipeDetail } from '@bluetape/core/contracts/recipes';
import {
  translationTargetLocaleSchema,
  type TranslationFieldRef,
} from '@bluetape/core/contracts/translations';
import { plainText } from './text';

export interface LanguageChoice {
  locale: string;
  kind: 'original' | 'family' | 'translated';
}

const base = (locale: string) => locale.trim().toLowerCase().split(/[-_]/)[0]!;

export const sameLanguage = (a: string | null | undefined, b: string | null | undefined) =>
  Boolean(a && b) && base(a!) === base(b!);

/** What each language calls itself. Phones can't be asked: Hermes has no `Intl.DisplayNames`. */
const LANGUAGE_NAMES: Record<string, string> = {
  ar: 'العربية',
  de: 'Deutsch',
  en: 'English',
  es: 'Español',
  fil: 'Filipino',
  fr: 'Français',
  hi: 'हिन्दी',
  id: 'Bahasa Indonesia',
  it: 'Italiano',
  ja: '日本語',
  ko: '한국어',
  ms: 'Bahasa Melayu',
  my: 'မြန်မာ',
  pt: 'Português',
  ru: 'Русский',
  ta: 'தமிழ்',
  th: 'ไทย',
  tl: 'Tagalog',
  tr: 'Türkçe',
  vi: 'Tiếng Việt',
  zh: '中文',
};

/** Null for a language that isn't known, or not listed above. */
export const languageName = (locale: string): string | null => LANGUAGE_NAMES[base(locale)] ?? null;

/** The language most of the saved recipe is in. Edits can leave a line in another. */
export function savedLanguage({ recipe, ingredients, steps }: RecipeDetail): string | null {
  const counts = new Map<string, number>();
  for (const { sourceLocale } of [...ingredients, ...steps]) {
    if (sourceLocale) counts.set(sourceLocale, (counts.get(sourceLocale) ?? 0) + 1);
  }
  const [most] = [...counts].sort((a, b) => b[1] - a[1]);
  return most?.[0] ?? recipe.titleLocale;
}

/** The source's language, the family's and the reader's, each language once. */
export function languageChoices(
  detail: RecipeDetail,
  familyLocale: string | undefined,
  readerLocale: string,
): LanguageChoice[] {
  const saved = savedLanguage(detail);
  const untranslated = !detail.original && sameLanguage(detail.recipe.sourceLanguage, saved);
  const wanted: Array<LanguageChoice | null> = [
    detail.original
      ? { locale: detail.original.locale, kind: 'original' }
      : untranslated && saved
        ? { locale: saved, kind: 'original' }
        : null,
    familyLocale ? { locale: familyLocale, kind: 'family' } : null,
    { locale: readerLocale, kind: 'translated' },
    // The saved text is always there to read, whoever imported it.
    saved ? { locale: saved, kind: 'translated' } : null,
  ];
  return wanted.reduce<LanguageChoice[]>((choices, choice) => {
    const readable =
      choice &&
      (choice.kind === 'original' ||
        sameLanguage(choice.locale, saved) ||
        translationTargetLocaleSchema.safeParse(base(choice.locale)).success);
    const listed = choice && choices.some(({ locale }) => sameLanguage(locale, choice.locale));
    return readable && !listed ? [...choices, choice] : choices;
  }, []);
}

/** Everything on the page that can be translated. */
export function recipeFields({ recipe, ingredients, steps }: RecipeDetail): TranslationFieldRef[] {
  return [
    { entityType: 'recipe', entityId: recipe.id, field: 'title' },
    ...(recipe.notes
      ? [{ entityType: 'recipe' as const, entityId: recipe.id, field: 'notes' as const }]
      : []),
    ...ingredients.map(({ id }) => ({
      entityType: 'recipeIngredient' as const,
      entityId: id,
      field: 'text' as const,
    })),
    ...steps.map(({ id }) => ({
      entityType: 'recipeStep' as const,
      entityId: id,
      field: 'text' as const,
    })),
  ];
}

export const fieldKey = ({
  entityId,
  field,
}: Pick<TranslationFieldRef, 'entityId' | 'field'>): string => `${entityId}:${field}`;

export interface RecipeText {
  title: string;
  notes: string | null;
  parts: Array<{ name: string; ingredients: string[]; steps: string[] }>;
}

/** The recipe in one language. A line with no translation yet stays as it was saved. */
export function recipeText(
  { recipe, sections }: RecipeDetail,
  translated: ReadonlyMap<string, string>,
): RecipeText {
  const text = (entityId: string, field: TranslationFieldRef['field'], saved: string) =>
    plainText(translated.get(fieldKey({ entityId, field })) ?? saved);
  return {
    title: text(recipe.id, 'title', recipe.title),
    notes: recipe.notes && text(recipe.id, 'notes', recipe.notes),
    parts: sections.map(({ name, ingredients, steps }) => ({
      name,
      ingredients: ingredients.map((row) => text(row.id, 'text', row.text)),
      steps: steps.map((row) => text(row.id, 'text', row.text)),
    })),
  };
}

/** The recipe as its source wrote it. */
export function originalText({ original, recipe }: RecipeDetail): RecipeText | null {
  return (
    original && {
      title: original.title,
      notes: recipe.notes && plainText(recipe.notes),
      parts: [{ name: '', ingredients: original.ingredients, steps: original.steps }],
    }
  );
}
