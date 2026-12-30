import { describe, expect, it } from 'vitest';
import { addUp, commonIngredient, isWater, readIngredient, readLine, readThing } from './ingredient';

const read = (line: string) => {
  const { name, amount } = readIngredient(line);
  return [amount, name];
};

describe('readIngredient', () => {
  it.each([
    ['400 ml coconut milk', '400 ml', 'Coconut milk'],
    ['600g chicken thighs, diced', '600g', 'Chicken thighs, diced'],
    ['200g/7oz plain flour', '200g/7oz', 'Plain flour'],
    ['1 1/2 cups of rice', '1 1/2 cups', 'Rice'],
    ['1½ tsp salt', '1½ tsp', 'Salt'],
    ['2-3 cloves garlic, minced', '2-3 cloves', 'Garlic, minced'],
    ['1 x 400g tin chopped tomatoes', '1 x 400g tin', 'Chopped tomatoes'],
    ['3 potatoes', '3', 'Potatoes'],
    ['2 large eggs', '2', 'Large eggs'],
    ['2 batang serai', '2 batang', 'Serai'],
    ['3 siung bawang putih, cincang', '3 siung', 'Bawang putih, cincang'],
    ['Chicken thighs, 600 g', '600 g', 'Chicken thighs'],
    ['Potatoes, 3', '3', 'Potatoes'],
    ['ကြက်သား ၃၀၀ ဂရမ်', '၃၀၀ ဂရမ်', 'ကြက်သား'],
    ['ကြက်ဥ ၃ လုံး', '၃ လုံး', 'ကြက်ဥ'],
  ])('takes %s apart', (line, amount, name) => {
    expect(read(line)).toEqual([amount, name]);
  });

  it.each(['Salt to taste', '5 spice powder', '3 in 1 coffee', '00 flour', '7up', '100% cocoa', '鸡腿肉 600 克', '2 cloves'])(
    'leaves %s whole',
    (line) => expect(read(line)).toEqual([null, line]),
  );
});

describe('commonIngredient', () => {
  it('looks past how it is cut', () => {
    expect(commonIngredient('Garlic, minced')?.id).toBe('garlic');
    expect(commonIngredient('Finely chopped onion')?.id).toBe('onion');
    expect(commonIngredient('Salt to taste')?.id).toBe('salt');
  });

  it('never guesses', () => {
    expect(commonIngredient('Almond milk')).toBeNull();
    expect(commonIngredient('Milk chocolate, chopped')).toBeNull();
  });
});

describe('readThing', () => {
  it.each([
    ['4 cloves of garlic, chopped', 'item:garlic', 'Garlic', '4 cloves'],
    ['1/2 tablespoon of cooking oil (optional, for glossy vegetables)', 'item:cooking-oil', 'Cooking oil', '1/2 tablespoon'],
    ['about one and a half tablespoon of cooking oil (for frying garlic)', 'item:cooking-oil', 'Cooking oil', null],
    ['1/8 tsp sesame seed oil', 'item:sesame-oil', 'Sesame seed oil', '1/8 tsp'],
    ['1 sdt garam', 'item:salt', 'Garam', '1 sdt'],
    ['a pinch of salt', 'item:salt', 'Salt', null],
    ['400g Hong Kong Baby Kailan', 'hong kong baby kailan', 'Hong Kong Baby Kailan', '400g'],
    ['2 cups [[recipe:r1|Stock]]', 'stock', '[[recipe:r1|Stock]]', '2 cups'],
  ])('reads %s', (line, key, name, amount) => {
    expect(readThing(line)).toEqual({ key, name, amount });
  });

  it('knows what comes from the tap', () => {
    expect(['a bit of water', 'Hot water', 'Water, for boiling', 'Air panas', 'ရေ'].filter(isWater)).toHaveLength(5);
    expect(['Coconut water', 'Water chestnuts', 'Airfryer paper'].filter(isWater)).toEqual([]);
  });
});

describe('addUp', () => {
  it.each([
    [['4 cloves', '3 cloves'], '7 cloves'],
    [['3', '6'], '9'],
    [['400g', '200 g'], '600 g'],
    [['0.1 kg', '0.2 kg'], '0.3 kg'],
    [['400 g', '200g'], '600g'],
    [['1/2 tsp', '1 tbsp', '2 tbsp'], '1/2 tsp + 3 tbsp'],
    [['1/2 cup', '1/2 cup', '1/2 cup'], '1 1/2 cup'],
    [['1/2 tsp', '½ tsp'], '1 tsp'],
    [['1½ tsp', '1 1/4 tsp'], '2 3/4 tsp'],
    [['1/3 cup', '2/3 cup', '1/3 cup'], '1 1/3 cup'],
    [['1.5 cups', '1/2 cups'], '2 cups'],
    [['1/2', '1/4'], '3/4'],
    [['1/0 cup', '1 cup'], '1/0 cup + 1 cup'],
    [['200g/7oz', '200g/7oz'], '200g/7oz + 200g/7oz'],
    [['2-3 cloves', '1 clove'], '2-3 cloves + 1 clove'],
    [[], null],
  ])('%j is %s', (amounts, total) => expect(addUp(amounts)).toBe(total));
});

describe('readLine', () => {
  const line = { savedIn: 'en', reader: 'id' };

  it('names a common item in the reader’s language before anything is translated', () => {
    const saved = '400 ml coconut milk, warm';
    expect(readLine({ ...line, shown: saved, saved })).toEqual({
      name: 'Santan',
      amount: '400 ml',
      original: 'Coconut milk, warm',
    });
  });

  it('keeps "to taste" in the saved wording', () => {
    const saved = 'Salt to taste';
    expect(readLine({ ...line, shown: saved, saved })).toMatchObject({
      name: 'Garam',
      original: saved,
    });
  });

  it('shows the saved wording under a translation', () => {
    expect(readLine({ ...line, shown: '2 batang serai', saved: '2 stalks lemongrass' })).toEqual({
      name: 'Serai',
      amount: '2 batang',
      original: 'Lemongrass',
    });
  });

  it('shows one name to someone who reads the saved language', () => {
    const saved = '3 potatoes';
    expect(readLine({ savedIn: 'en', reader: 'en', shown: saved, saved }).original).toBeNull();
  });
});
