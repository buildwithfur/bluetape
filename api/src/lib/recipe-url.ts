import type { RecipeSourceType } from '@bluetape/core/contracts/recipes';
import { AppError } from './errors.js';

/**
 * Source-URL normalization for recipe imports.
 *
 * Mirrors `convex/recipes.ts#normalizeRecipeSource` so the Convex and Postgres
 * backends compute the same cache key: lowercase host, no fragment, tracking
 * parameters dropped, remaining parameters sorted, one trailing slash removed.
 * It is also the import de-duplication key, so changing it changes identity.
 */

const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'igsh',
  'igshid',
  'si',
  'feature',
  'utm_campaign',
  'utm_content',
  'utm_medium',
  'utm_source',
  'utm_term',
]);

export interface NormalizedRecipeSource {
  sourceUrl: string;
  normalizedSourceUrl: string;
  sourceDomain: string;
  sourceType: RecipeSourceType;
}

export function sourceTypeFor(hostname: string): RecipeSourceType {
  const host = hostname.toLowerCase().replace(/^www\./, '');
  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) return 'tiktok';
  if (host === 'instagram.com' || host.endsWith('.instagram.com')) {
    return 'instagram';
  }
  if (
    host === 'youtu.be' ||
    host === 'youtube.com' ||
    host.endsWith('.youtube.com')
  ) {
    return 'youtube';
  }
  return 'website';
}

/** Parses/normalizes a public recipe URL or throws a 400 `bad_request`. */
export function normalizeRecipeSource(raw: string): NormalizedRecipeSource {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new AppError(400, 'bad_request', 'Enter a valid public recipe URL');
  }

  if (
    (url.protocol !== 'https:' && url.protocol !== 'http:') ||
    url.username ||
    url.password
  ) {
    throw new AppError(400, 'bad_request', 'Enter a public http or https URL');
  }

  url.hash = '';
  url.hostname = url.hostname.toLowerCase();
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING_PARAMS.has(key.toLowerCase())) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  if (url.pathname !== '/') {
    url.pathname = url.pathname.replace(/\/+$/, '');
  }

  const sourceUrl = url.toString();
  return {
    sourceUrl,
    normalizedSourceUrl: sourceUrl,
    sourceDomain: url.hostname.replace(/^www\./, ''),
    sourceType: sourceTypeFor(url.hostname),
  };
}
