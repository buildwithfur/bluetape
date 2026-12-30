import type { RecipeImportJob } from '@bluetape/core/contracts/recipes';

/** The web address in what someone typed or shared, or null. */
export function webLink(text: string): string | null {
  const shared = /https?:\/\/\S+/i.exec(text)?.[0];
  const link = shared ?? text.trim();
  if (!/^(https?:\/\/)?([\p{L}\d-]+\.)+[\p{L}\d-]+(:\d+)?([/?#]\S*)?$/iu.test(link)) return null;
  return shared ?? `https://${link}`;
}

/** A link short enough for one line. */
export const shortLink = (url: string): string =>
  url
    .replace(/^https?:\/\/(www\.)?/i, '')
    .replace(/[?#].*$/, '')
    .replace(/\/$/, '');

type Step = 'openingVideo' | 'readingCaptions' | 'listening' | 'readingPage' | 'writing';

const VIDEO_STEPS: Step[] = ['openingVideo', 'readingCaptions', 'listening', 'writing'];
const PAGE_STEPS: Step[] = ['readingPage', 'writing'];

const STEP_OF_STAGE: Partial<Record<RecipeImportJob['stage'], Step>> = {
  reading_caption: 'readingCaptions',
  transcribing: 'listening',
  extracting_recipe: 'writing',
};

/** Where a running import has got to, out of the steps its kind of link goes through. */
export function importProgress({
  sourceType,
  stage,
}: Pick<RecipeImportJob, 'sourceType' | 'stage'>) {
  const steps = sourceType === 'website' ? PAGE_STEPS : VIDEO_STEPS;
  const at = Math.max(
    0,
    steps.findIndex((step) => step === STEP_OF_STAGE[stage]),
  );
  return { at, count: steps.length, step: steps[at]! };
}

export function importProblem({
  sourceType,
  lastErrorCode,
}: Pick<RecipeImportJob, 'sourceType' | 'lastErrorCode'>) {
  if (lastErrorCode === 'recipe_not_found') return 'noRecipe';
  if (lastErrorCode !== 'site_blocked' && lastErrorCode !== 'source_unavailable') return 'other';
  return sourceType === 'youtube' ? 'youtube' : 'link';
}
