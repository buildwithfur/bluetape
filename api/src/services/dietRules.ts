/**
 * Dishes known to break a diet entry, or to be fine with it. The planner and the
 * checker are told the same lists, and `knownBreak` applies the first one in
 * code, so the plainest mistakes never rest on a model. The lists are not
 * complete: the check in `dietCheck.ts` covers the rest.
 */
interface DietRule {
  /** The entry as people write it, in the app's languages. */
  entry: RegExp;
  about: string;
  /** Names, or parts of names, in dishes and ingredients. */
  never: string[];
  fine: string[];
}

const RULES: DietRule[] = [
  {
    entry: /\bnuts?\b|peanut|kacang|အခွံမာ|မြေပဲ/i,
    about: 'Nuts include peanuts and candlenuts (kemiri).',
    never: [
      'gado gado', 'satay', 'sate', 'pecel', 'karedok', 'ketoprak', 'lotek', 'rujak', 'siomay',
      'batagor', 'asinan', 'tahu telur', 'soto ayam', 'soto betawi', 'bumbu kuning', 'rendang',
      'semur', 'opor', 'ungkep', 'ayam suwir', 'pesmol', 'sayur lodeh', 'sayur asem', 'pepes',
      'ayam goreng kalasan', 'kung pao', 'gong bao', 'dan dan', 'massaman', 'pad thai', 'peanut', 'peanuts', 'candlenut',
      'candlenuts', 'kemiri', 'cashew', 'cashews', 'almond', 'almonds', 'walnut', 'walnuts',
      'hazelnut', 'hazelnuts', 'pistachio', 'pistachios', 'bumbu kacang', 'saus kacang',
      'kacang tanah', 'kacang mete',
    ],
    fine: [
      'sop ayam', 'sayur bening', 'tumis kangkung', 'tumis buncis', 'ayam kecap',
      'ikan bakar kecap', 'perkedel', 'cap cay', 'tahu bacem',
    ],
  },
  {
    // Not spicy, or an age from 0 to 4.
    entry:
      /(?:not|no|non)[ -]?spic|\bmild\b|toddler|(?:tidak|tanpa) pedas|balita|မစပ်|(?:^|\D)[0-4](?:\D.*)?(?:years? old|tahun)|[၀-၄].*နှစ်/i,
    about: 'Small children and "not spicy" need dishes that are mild as traditionally cooked.',
    never: [
      'sambal', 'rica rica', 'balado', 'dabu dabu', 'rendang', 'penyet', 'geprek', 'betutu',
      'woku', 'mapo', 'kung pao', 'gong bao', 'dan dan', 'mala', 'twice cooked pork',
      'tumis kangkung', 'tumis buncis', 'hot and sour', 'laksa', 'tom yum', 'vindaloo',
    ],
    fine: [],
  },
];

const words = (text: string) => ` ${text.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).join(' ')} `;

const rulesFor = (diet: string[]) =>
  RULES.flatMap((rule) => {
    const entry = diet.find((text) => rule.entry.test(text));
    return entry === undefined ? [] : [{ ...rule, entry }];
  });

export interface DietBreak {
  /** The diet entry, as the household wrote it. */
  entry: string;
  /** What in the dish goes against it. */
  because: string;
}

/** The rule this dish is known to break. */
export function knownBreak(
  dish: { name: string; ingredients: string[] },
  diet: string[],
): DietBreak | null {
  const text = [dish.name, ...dish.ingredients].map(words).join('|');
  for (const { entry, never } of rulesFor(diet)) {
    const because = never.find((name) => text.includes(` ${name} `));
    if (because) return { entry, because };
  }
  return null;
}

/** Dish names, or parts of names, that this diet rules out. */
export const forbiddenNames = (diet: string[]): string[] => [
  ...new Set(rulesFor(diet).flatMap(({ never }) => never)),
];

/** What this diet means, as prompt lines. What one entry forbids, no other calls fine. */
export function dietGuide(diet: string[]): string {
  const forbidden = forbiddenNames(diet);
  return rulesFor(diet)
    .map(({ entry, about, fine }) => {
      const safe = fine.filter((name) => !forbidden.includes(name));
      return (
        `\n- "${entry}": ${about}` +
        (safe.length > 0
          ? ` Usually made without it, so fine unless the listed ingredients say otherwise: ${safe.join(', ')}.`
          : '')
      );
    })
    .join('');
}
