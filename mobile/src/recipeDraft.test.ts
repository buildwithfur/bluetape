import { describe, expect, it } from 'vitest';
import { draftOf, draftProblem, emptyPart, partNameProblem, savedDraft, type SavedRecipe } from './recipeDraft';

const saved: SavedRecipe = {
  title: 'Chicken curry',
  notes: null,
  sections: [
    {
      name: '',
      ingredients: [{ text: '[[recipe:abc|Curry paste]], 4 tbsp' }, { text: '600 g chicken' }],
      steps: [{ text: 'Fry the paste.' }],
    },
  ],
};

describe('draftOf and savedDraft', () => {
  it('shows a link as words and saves it back untouched', () => {
    const draft = draftOf(saved);
    expect(draft.parts[0]!.ingredients[0]).toBe('Curry paste, 4 tbsp');
    expect(savedDraft(draft, saved).sections[0]!.ingredients).toEqual([
      '[[recipe:abc|Curry paste]], 4 tbsp',
      '600 g chicken',
    ]);
  });

  it('drops blank lines and empty parts', () => {
    const draft = {
      title: ' Curry ',
      notes: ' ',
      parts: [
        { name: '', ingredients: ['rice', ' '], steps: [''] },
        emptyPart(),
        { name: ' Sauce ', ingredients: [], steps: ['Boil it.'] },
      ],
    };
    expect(savedDraft(draft, saved)).toEqual({
      title: 'Curry',
      notes: null,
      sections: [
        { name: '', ingredients: ['rice'], steps: [] },
        { name: 'Sauce', ingredients: [], steps: ['Boil it.'] },
      ],
    });
  });
});

describe('draftProblem', () => {
  const part = { name: 'Sauce', ingredients: ['soy'], steps: ['Mix.'] };
  const problem = (change: object) =>
    draftProblem({ title: 'Curry', notes: '', parts: [part], ...change });

  it('names the first thing that is missing', () => {
    expect(problem({})).toBeNull();
    expect(problem({ title: ' ' })).toBe('title');
    expect(problem({ parts: [{ ...part, ingredients: [''] }] })).toBe('ingredients');
    expect(problem({ parts: [{ ...part, steps: [] }] })).toBe('steps');
    expect(problem({ parts: [part, { ...part, name: 'sauce ' }] })).toBe('partNames');
  });

  it('wants a name for every part after the first, unless it is empty', () => {
    const plain = { ...part, name: '' };
    expect(partNameProblem([plain, part], 0)).toBeNull();
    expect(partNameProblem([part, plain], 1)).toBe('missing');
    expect(partNameProblem([part, { ...part, name: 'SAUCE' }], 1)).toBe('taken');
    expect(problem({ parts: [part, emptyPart()] })).toBeNull();
  });
});
