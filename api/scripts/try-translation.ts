/**
 * Translates made-up household notes with the live model, to check a change of
 * prompt, model or limits. Run it with the API's own environment:
 *
 *   npx tsx scripts/try-translation.ts
 */
import { protectTranslatableText, restoreTranslatedText } from '../src/translation/protection.js';
import { translateBatch } from '../src/translation/provider.js';

const ROUTINE = `**Morning**
• Wipe the table and the kitchen counter with the blue cloth
• Clothes at 40 degrees, never the wool ones, see [[page:n1|Washing machine]]
1. Rice for 4, water up to the line
2. Take the chicken out of the freezer before 10:30

If the floor is wet, put the sign out first. Don't use bleach near the kids' toys lah.`;

const samples = [
  { name: 'short', mode: 'label' as const, text: 'Cook [[recipe:r1|Chicken stew]] for 4' },
  { name: 'routine', mode: 'document' as const, text: ROUTINE },
  { name: 'longest', mode: 'document' as const, text: Array(8).fill(ROUTINE).join('\n\n') },
];

for (const targetLocale of ['my', 'id']) {
  for (const { name, mode, text } of samples) {
    const started = Date.now();
    const guarded = protectTranslatableText(text);
    try {
      const [result] = await translateBatch([{ id: name, text: guarded.text, targetLocale, mode }]);
      const translated = restoreTranslatedText(result!.translatedText, guarded);
      const lines = `${text.split('\n').length} lines became ${translated.split('\n').length}`;
      console.log(`\n${targetLocale} ${name}: ${Date.now() - started} ms, ${lines}`);
      console.log(translated.slice(0, 900));
    } catch (error) {
      console.log(`\n${targetLocale} ${name}: failed after ${Date.now() - started} ms`, error);
    }
  }
}
