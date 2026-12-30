import { describe, expect, it } from 'vitest';
import type { RecipeDetail } from '@bluetape/core/contracts/recipes';
import { languageChoices, originalText, recipeFields, recipeText, savedLanguage } from './recipeLanguage';

function recipe({ saved, source, translated }: { saved: string; source: string; translated: boolean }) {
  const row = { familyId: 'f', recipeId: 'r', section: null, sourceLocale: saved };
  const ingredients = [{ ...row, id: 'i1', text: '[[recipe:x|Curry paste]]', sortOrder: 0 }];
  const steps = [{ ...row, id: 's1', text: 'Fry it.', sortOrder: 0 }];
  return {
    recipe: { id: 'r', title: 'Curry', titleLocale: saved, sourceLanguage: source, notes: null },
    original: translated
      ? { locale: source, title: '咖喱', ingredients: ['咖喱酱'], steps: ['炒。'] }
      : null,
    ingredients,
    steps,
    sections: [{ name: '', ingredients, steps }],
    canManage: true,
  } as unknown as RecipeDetail;
}

const listed = (...args: Parameters<typeof languageChoices>) =>
  languageChoices(...args).map(({ locale, kind }) => `${locale} ${kind}`);

describe('languageChoices', () => {
  it('lists the original, the family language and the reader language', () => {
    const chinese = recipe({ saved: 'en', source: 'zh', translated: true });
    expect(listed(chinese, 'en', 'id')).toEqual(['zh original', 'en family', 'id translated']);
  });

  it('lists each language once', () => {
    const english = recipe({ saved: 'en', source: 'en-US', translated: false });
    expect(listed(english, 'en', 'en')).toEqual(['en original']);
  });

  it('offers no original for a translated recipe that was saved without one', () => {
    const old = recipe({ saved: 'en', source: 'zh', translated: false });
    expect(listed(old, 'en', 'my')).toEqual(['en family', 'my translated']);
  });

  it('keeps the saved text readable when it is in another language', () => {
    const helpers = recipe({ saved: 'id', source: 'zh', translated: true });
    expect(listed(helpers, 'en', 'en')).toEqual(['zh original', 'en family', 'id translated']);
  });
});

describe('the recipe in one language', () => {
  const detail = recipe({ saved: 'en', source: 'zh', translated: true });

  it('knows what it was saved in, even after someone edits a line', () => {
    detail.steps.push({ ...detail.steps[0]!, id: 's2', text: 'Add rice.' });
    detail.steps[0] = { ...detail.steps[0]!, sourceLocale: 'id' };
    expect(savedLanguage(detail)).toBe('en');
  });

  it('uses a translation where there is one, and shows links as words', () => {
    expect(recipeFields(detail).map(({ entityId }) => entityId)).toEqual(['r', 'i1', 's1', 's2']);
    expect(recipeText(detail, new Map([['r:title', 'Kari']]))).toMatchObject({
      title: 'Kari',
      parts: [{ ingredients: ['Curry paste'] }],
    });
    expect(originalText(detail)?.title).toBe('咖喱');
  });
});
