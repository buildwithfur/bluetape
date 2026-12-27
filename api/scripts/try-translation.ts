/**
 * Translates made-up household text into Burmese, Indonesian and English with
 * real models, and prints the result. Makes one paid call per language and model.
 *
 *   OPENROUTER_API_KEY=... npx tsx api/scripts/try-translation.ts [model...]
 */
import {
  DEFAULT_TRANSLATION_MODEL,
  translateBatch,
  type TranslationMode,
} from '../src/translation/provider.js';

const TEXTS: Array<[TranslationMode, string]> = [
  ['label', 'Thaw chicken'],
  ['instruction', 'Dont mop the kitchen today, only sweep. Finish before 3pm.'],
  ['ingredient', '2 tbsp dark soy sauce'],
  ['document', '# Bedtime\n\n- Bath at **7pm**\n- No screens after 7:30pm'],
];
const INDONESIAN: Array<[TranslationMode, string]> = [
  ['instruction', 'Bu, susu sudah habis, besok saya beli ya.'],
];

const models = process.argv.slice(2);
for (const model of models.length > 0 ? models : [DEFAULT_TRANSLATION_MODEL]) {
  for (const targetLocale of ['my', 'id', 'en']) {
    const texts = targetLocale === 'en' ? INDONESIAN : TEXTS;
    const inputs = texts.map(([mode, text], index) => ({
      id: String(index + 1),
      text,
      targetLocale,
      mode,
    }));
    const started = Date.now();
    try {
      const results = await translateBatch(inputs, { model });
      console.log({
        model,
        targetLocale,
        seconds: (Date.now() - started) / 1000,
        results: results.map(({ translatedText }, index) => [texts[index][1], translatedText]),
      });
    } catch (error) {
      const seconds = (Date.now() - started) / 1000;
      console.log({ model, targetLocale, seconds, error: String(error) });
    }
  }
}
