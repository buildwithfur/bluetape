/**
 * OpenRouter translation gateway.
 *
 * Owns the prompt, the model choice and the reply's validation. The call itself
 * is in `lib/openrouter.ts`.
 */
import {
  completeJson,
  envValue,
  ProviderError,
  withFallback,
  type ReasoningEffort,
} from '../lib/openrouter.js';

const PROVIDER = 'openrouter';
const DEADLINE_MS = 60_000;
export const DEFAULT_TRANSLATION_MODEL = 'google/gemini-3.5-flash-lite';
export const DEFAULT_TRANSLATION_REASONING_EFFORT = 'minimal';

const TRANSLATION_REASONING_EFFORTS = [
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
] as const satisfies readonly ReasoningEffort[];

export type TranslationMode =
  | 'label'
  | 'instruction'
  | 'ingredient'
  | 'document';

export interface TranslationProviderInput {
  id: string;
  text: string;
  targetLocale: string;
  mode: TranslationMode;
}

export interface TranslationProviderResult {
  id: string;
  detectedSourceLocale: string;
  normalizedSource: string;
  translatedText: string;
  sourceIsTarget: boolean;
  provider: typeof PROVIDER;
  model: string;
}

/** Injected in tests and reusable by the future L5 cron lane. */
export type TranslateBatch = (
  inputs: TranslationProviderInput[],
) => Promise<TranslationProviderResult[]>;

export interface TranslateBatchOptions {
  fetchImpl?: typeof fetch;
  apiKey?: string;
  model?: string;
  reasoningEffort?: string;
  timeoutMs?: number;
}

interface RawResult {
  id?: unknown;
  detectedSourceLocale?: unknown;
  normalizedSource?: unknown;
  translatedText?: unknown;
  sourceIsTarget?: unknown;
}

export function translationReasoningEffort(
  configured: string | undefined,
): ReasoningEffort {
  const effort =
    configured?.trim().toLowerCase() || DEFAULT_TRANSLATION_REASONING_EFFORT;
  if (!(TRANSLATION_REASONING_EFFORTS as readonly string[]).includes(effort)) {
    throw new ProviderError('provider_invalid_reasoning_effort');
  }
  return effort as ReasoningEffort;
}

function baseLocale(locale: string): string {
  return locale.trim().toLowerCase().split(/[-_]/)[0] ?? '';
}

const TARGET_LANGUAGE_BY_LOCALE: Record<
  string,
  { language: string; tag: string }
> = {
  en: { language: 'English', tag: 'en' },
  my: {
    language: 'Burmese (Myanmar language; မြန်မာဘာသာ; never Malay)',
    tag: 'my-MM',
  },
  id: { language: 'Indonesian (Bahasa Indonesia)', tag: 'id-ID' },
};

function targetForLocale(locale: string): { language: string; tag: string } {
  const target = TARGET_LANGUAGE_BY_LOCALE[baseLocale(locale)];
  if (!target) {
    throw new ProviderError('provider_unsupported_target_locale');
  }
  return target;
}

export function targetLanguageForLocale(locale: string): string {
  return targetForLocale(locale).language;
}

export function targetLanguageTagForLocale(locale: string): string {
  return targetForLocale(locale).tag;
}

export function parseProviderResults(
  content: string,
  inputs: TranslationProviderInput[],
  model = DEFAULT_TRANSLATION_MODEL,
): TranslationProviderResult[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new ProviderError('provider_invalid_json');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new ProviderError('provider_invalid_shape');
  }
  const rawResults = (parsed as { results?: unknown }).results;
  if (!Array.isArray(rawResults) || rawResults.length !== inputs.length) {
    throw new ProviderError('provider_invalid_shape');
  }

  const byId = new Map(
    rawResults.map((result) => {
      const item = result as RawResult;
      return [item.id, item] as const;
    }),
  );

  return inputs.map((input) => {
    const item = byId.get(input.id);
    if (
      !item ||
      typeof item.detectedSourceLocale !== 'string' ||
      typeof item.normalizedSource !== 'string' ||
      typeof item.translatedText !== 'string' ||
      typeof item.sourceIsTarget !== 'boolean' ||
      !item.detectedSourceLocale.trim() ||
      !item.normalizedSource.trim()
    ) {
      throw new ProviderError('provider_invalid_shape');
    }

    const sourceIsTarget =
      baseLocale(item.detectedSourceLocale) === baseLocale(input.targetLocale);
    if (!sourceIsTarget && !item.translatedText.trim()) {
      throw new ProviderError('provider_empty_translation');
    }

    return {
      id: input.id,
      detectedSourceLocale: item.detectedSourceLocale,
      normalizedSource: item.normalizedSource,
      translatedText: item.translatedText,
      sourceIsTarget,
      provider: PROVIDER,
      model,
    };
  });
}

function systemPrompt(): string {
  return (
    'You interpret and translate informal household instructions. For each item, first infer the intended meaning from colloquial, dialectal, grammatically incomplete, code-switched, or speech-like text. ' +
    'Write normalizedSource as a clear, natural standard-English sentence, then translate that normalized meaning into the requested target language in the same response. ' +
    'Resolve fillers, discourse particles, omitted words, local idioms, and nonstandard grammar from context instead of copying them literally. ' +
    "Treat each item's targetLanguage as authoritative; specifically, locale my means Burmese/Myanmar (မြန်မာဘာသာ), never Malay. " +
    'When the intended speech act is a command, normalizedSource must be a direct imperative rather than a description of the listener\'s habits. ' +
    "Honor each item's mode: label means a short title, ingredient means concise recipe ingredient wording with quantities and units unchanged, instruction means a direct actionable sentence, and document means preserve the Markdown structure, paragraph breaks, list markers, and wiki-link syntax while translating only human-readable text. " +
    'Preserve every action, object, negation, name, quantity, date, sequence, urgency, URL, code span, and __BT_*__ placeholder. ' +
    'Do not add advice or make an instruction stricter or weaker. ' +
    'Return valid JSON only as {"results":[{"id":string,"detectedSourceLocale":string,"normalizedSource":string,"translatedText":string,"sourceIsTarget":boolean}]}. ' +
    'Use BCP-47-like locale codes. If source and target are the same language, set sourceIsTarget true and copy the source meaning without translating.'
  );
}

export async function translateBatch(
  inputs: TranslationProviderInput[],
  options: TranslateBatchOptions = {},
): Promise<TranslationProviderResult[]> {
  if (inputs.length === 0) return [];

  const model =
    options.model ??
    envValue('OPENROUTER_TRANSLATION_MODEL') ??
    DEFAULT_TRANSLATION_MODEL;
  const reasoningEffort = translationReasoningEffort(
    options.reasoningEffort ??
      envValue('OPENROUTER_TRANSLATION_REASONING_EFFORT'),
  );

  // The reply holds each text twice: tidied up, and translated.
  const size = inputs.reduce((total, input) => total + input.text.length, 0);

  // The app gives up after 70 seconds, so both models share this.
  const deadline = AbortSignal.timeout(DEADLINE_MS);
  return withFallback(model, async (model) => {
    const content = await completeJson(
      {
        model,
        reasoningEffort,
        temperature: 0.1,
        // Reasoning tokens count against the output budget. Preserve room for
        // the same eight-field JSON batch when reasoning is enabled.
        maxTokens: Math.min(16_000, (reasoningEffort === 'none' ? 1200 : 2400) + size * 2),
        timeoutMs: options.timeoutMs ?? Math.min(DEADLINE_MS, 20_000 + size * 5),
        system: systemPrompt(),
        input: {
          items: inputs.map((input) => ({
            ...input,
            targetLocale: targetLanguageTagForLocale(input.targetLocale),
            targetLanguage: targetLanguageForLocale(input.targetLocale),
          })),
        },
      },
      { apiKey: options.apiKey, fetchImpl: options.fetchImpl, signal: deadline },
    );
    return parseProviderResults(content, inputs, model);
  });
}
