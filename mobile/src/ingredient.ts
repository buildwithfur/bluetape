import { commonItemNamed, commonNameFor, itemKey, type CommonItem } from '@bluetape/core/items';
import { plainText } from './text';

const DIGITS = '0-9၀-၉';
const NUMBER = `(?:(?!0[${DIGITS}])[${DIGITS}]+(?:[.,/][${DIGITS}]+)?(?:\\s?[½⅓⅔¼¾⅛]|\\s[1-9]/[1-9])?|[½⅓⅔¼¾⅛])`;
const SEVERAL = `(?:about |around |sekitar |±\\s?|~\\s?)?${NUMBER}(?:\\s?(?:-|–|to|sampai)\\s?${NUMBER})?`;

/** Longer words first where one starts another. */
const UNITS = [
  // Weight and volume.
  'kilograms?|kilogram|kgs?|kg|milligrams?|mg|grams?|gram|gr|gm|g|millilit(?:er|re)s?|mililiter|ml|cl|dl|lit(?:er|re)s?|liter|l|ounces?|oz|pounds?|lbs?|pints?|quarts?',
  // Spoons and cups.
  'tablespoons?|tbsps?|tbs|teaspoons?|tsps?|cups?|sendok makan|sdm|sendok teh|sdt|sendok|cangkir|gelas',
  // By the piece or the pack.
  'pieces?|pcs?|cloves?|stalks?|sticks?|sprigs?|slices?|heads?|bunch(?:es)?|handfuls?|pinch(?:es)?|dash(?:es)?|knobs?|sheets?|cans?|tins?|jars?|bottles?|packets?|packs?|bags?|box(?:es)?',
  'batang|siung|butir|buah|lembar|helai|ikat|ekor|potong|iris|ruas|genggam|jumput|bungkus|kaleng|botol|papan|biji|ons',
  'ကီလိုဂရမ်|ကီလို|ဂရမ်|မီလီလီတာ|လီတာ|အောင်စ|ကျပ်သား|ပိဿာ',
  'စားပွဲတင်ဇွန်း|ထမင်းစားဇွန်း|လက်ဖက်ရည်ဇွန်း|ဇွန်း|ခွက်',
  'လုံး|တက်|ချောင်း|မွှာ|စည်း|ရွက်|ခု|ဘူး|ပုလင်း|ထုပ်',
].join('|');
const UNIT = `(?:${UNITS})(?![\\p{L}\\p{M}])\\.?`;
const MEASURE = `${SEVERAL}\\s?${UNIT}`;
/** "400 g", "200g/7oz", "1 x 400 ml can", "2 cans (400 ml)". */
const AMOUNT = `(?:${NUMBER}\\s?[x×]\\s?)?${MEASURE}(?:\\s?/\\s?${MEASURE})?(?:\\s${UNIT})?(?:\\s?\\(${MEASURE}\\))?`;

const FIRST = new RegExp(`^(${AMOUNT})\\s+(?:of\\s+)?(.+)$`, 'iu');
const FIRST_COUNT = new RegExp(`^(${SEVERAL})\\s+(?!in\\b|spices?\\b|${UNIT}$)(\\p{L}.+)$`, 'iu');
const LAST = new RegExp(`^(.+?)(?:\\s*[,:–-])?\\s+(${AMOUNT})$`, 'iu');
const LAST_COUNT = new RegExp(`^(.+?)\\s*[,:]\\s*(${SEVERAL})$`, 'iu');

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export interface Ingredient {
  name: string;
  /** Null when the line has none, or none that can be told apart for certain. */
  amount: string | null;
}

/** Takes "400 ml coconut milk" or "Coconut milk, 400 ml" apart. No word is ever dropped but "of". */
export function readIngredient(line: string): Ingredient {
  const text = line.trim();
  const first = FIRST.exec(text) ?? FIRST_COUNT.exec(text);
  const last = first ? null : (LAST.exec(text) ?? LAST_COUNT.exec(text));
  const [name, amount] = first ? [first[2]!, first[1]!] : last ? [last[1]!, last[2]!] : [text, null];
  return { name: capital(name), amount };
}

/** How it is cut or cleaned, which doesn't change what it is. */
const PREPARED =
  /\b(?:(?:finely|roughly|thinly|freshly)\s+)?(?:chopped|sliced|diced|minced|grated|peeled|boneless|skinless|to taste|cincang|iris|secukupnya)\b/gi;

/** An amount in words: "one and a half tablespoons of", "a bit of". */
const LOOSE_AMOUNT = new RegExp(
  `^(?:[\\p{L}\\s]+\\s)?(?:(?:${UNIT}|bit|splash|drizzle|drops?)\\s+of|little|sedikit)\\s+`,
  'iu',
);

/** The ways to read what an ingredient is, the fullest first. */
function readings(name: string): string[] {
  const alone = name.replace(/\s*[,(].*$/u, '');
  const plain = alone.replace(PREPARED, ' ').replace(/\s+/g, ' ').trim();
  return [name, alone, plain, plain.replace(LOOSE_AMOUNT, '')];
}

/** The part of an ingredient that names a common item. */
const commonPart = (name: string): string | undefined => readings(name).find(commonItemNamed);

/** The common item an ingredient is, looked up by its name alone. */
export function commonIngredient(name: string): CommonItem | null {
  const part = commonPart(name);
  return part ? commonItemNamed(part) : null;
}

/** Comes from the tap. */
const WATER =
  /^(?:(?:hot|cold|warm|lukewarm|boiling|boiled|iced?|tap|filtered)\s+)*water$|^air(?:\s(?:panas|dingin|hangat|matang|mendidih|putih|es))?$|^ရေ(?:နွေး|အေး)?$/i;

export const isWater = (name: string): boolean => readings(name).some((part) => WATER.test(part));

/** One ingredient as a thing to buy. */
export interface Thing {
  /** The same for every way to write the thing. */
  key: string;
  /** What it is, without how much of it or how it is cut. */
  name: string;
  amount: string | null;
}

export function readThing(line: string): Thing {
  const { name, amount } = readIngredient(line);
  const part = commonPart(plainText(name).trim()) ?? name;
  return { key: itemKey(part), name: capital(part), amount };
}

const LEFT_NUMBER = /^(\d+(?:\.\d+)?)\s?(.*)$/;

/** Amounts of the same thing from several dishes, added up as far as they are alike. */
export function addUp(amounts: string[]): string | null {
  const sums: Array<{ total: number | null; text: string; rest: string }> = [];
  for (const text of amounts) {
    const [, number, rest = ''] = LEFT_NUMBER.exec(text) ?? [];
    // "1/2 tsp", "2-3 cloves" and "1 x 400 g" stay as they are.
    const total = number && !/^[/½⅓⅔¼¾⅛–x×-]|\d/.test(rest) ? Number(number) : null;
    const same = sums.find(
      (sum) => sum.total !== null && sum.rest.toLowerCase() === rest.toLowerCase(),
    );
    if (total === null || same?.total == null) {
      sums.push({ total, text, rest });
      continue;
    }
    same.total = Math.round((same.total + total) * 100) / 100;
    same.text = text.replace(number!, String(same.total));
  }
  return sums.map(({ text }) => text).join(' + ') || null;
}

export interface ReadLine extends Ingredient {
  /** The saved wording, when `name` is in another language. */
  original: string | null;
}

/**
 * An ingredient for someone reading in `reader`. `shown` is the line in the language on the page.
 * While that is still the saved wording, a common item gets its name from the app.
 */
export function readLine({
  shown,
  saved,
  savedIn,
  reader,
}: {
  shown: string;
  /** Null when the page's lines don't match the saved ones. */
  saved: string | null;
  savedIn: string | null;
  reader: string;
}): ReadLine {
  const { name, amount } = readIngredient(shown);
  if (saved === null) return { name, amount, original: null };
  if (shown !== saved) {
    const original = readIngredient(saved).name;
    return { name, amount, original: original === name ? null : original };
  }
  const part = commonPart(name);
  const own = part && commonNameFor(part, savedIn, reader);
  return own ? { name: own, amount, original: name } : { name, amount, original: null };
}
