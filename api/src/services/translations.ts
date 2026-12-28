import { createHash, randomUUID } from 'node:crypto';
import { and, asc, count, eq, gt, isNull, lte, or, sql } from 'drizzle-orm';
import {
  TRANSLATION_BATCH,
  TRANSLATION_TARGET_LOCALES,
  type TranslationActivityResponse,
  type TranslationFieldRef,
  type TranslationFieldResult,
  type TranslationReadRequest,
  type TranslationReadResponse,
  type TranslationRequest,
  type TranslationRequestResponse,
  type TranslationTargetLocale,
} from '@bluetape/core/contracts/translations';
import type { Database } from '../db/client.js';
import {
  contentTranslations,
  groceryItems,
  pages,
  recipeIngredients,
  recipeSteps,
  recipes,
  routines,
  tasks,
} from '../db/schema.js';
import { AppError } from '../lib/errors.js';
import { ProviderError } from '../lib/openrouter.js';
import {
  protectTranslatableText,
  restoreTranslatedText,
  type ProtectedText,
} from '../translation/protection.js';
import {
  translateBatch,
  type TranslateBatch,
  type TranslationProviderResult,
} from '../translation/provider.js';
import { assertFamily, requireAiConsent } from './permissions.js';
import { requireActiveFamily } from './today.js';

/** Keep each provider request comfortably within the response-token budget. */
export const MAX_PROVIDER_BATCH = TRANSLATION_BATCH;
/** A request processes at most one provider batch inline; cron drains the rest. */
export const MAX_INLINE_CLAIMS = MAX_PROVIDER_BATCH;
/** Long texts go in calls of their own, so a slow one doesn't hold up or spoil the rest. */
const MAX_PROVIDER_CHARACTERS = 1500;
export const TRANSLATION_LEASE_MS = 2 * 60 * 1000;
export const TRANSLATION_RETRY_MS = 5 * 60 * 1000;

type ContentTranslationRow = typeof contentTranslations.$inferSelect;
type TranslationMode = 'label' | 'instruction' | 'ingredient' | 'document';

export interface TranslationServiceDeps {
  /** Injected in tests; defaults to the real OpenRouter gateway. */
  translate?: TranslateBatch;
  /** Maximum claims processed inline by `requestTranslations`. */
  inlineLimit?: number;
  now?: () => number;
}

interface SourceField {
  source: string;
  sourceLocale: string | null;
  mode: TranslationMode;
}

interface TranslationClaim {
  translationId: string;
  familyId: string;
  ref: TranslationFieldRef;
  targetLocale: string;
  sourceHash: string;
  generation: number;
}

type TranslationCompletion =
  | {
      status: 'ready';
      detectedSourceLocale: string;
      normalizedSource: string;
      translatedText: string;
      provider: string;
      model: string;
    }
  | {
      status: 'source_is_target';
      detectedSourceLocale: string;
      provider: string;
      model: string;
    }
  | { status: 'failed'; errorCode: string };

export interface ProcessTranslationResult {
  claimed: number;
  ready: number;
  failed: number;
  sourceIsTarget: number;
  skipped: number;
}

const EMPTY_RESULT: ProcessTranslationResult = {
  claimed: 0,
  ready: 0,
  failed: 0,
  sourceIsTarget: 0,
  skipped: 0,
};

function sourceHash(source: string): string {
  return createHash('sha256').update(source, 'utf8').digest('hex');
}

function baseLocale(locale: string): string {
  return locale.trim().toLowerCase().split(/[-_]/)[0] ?? '';
}

function localesMatch(
  sourceLocale: string | null | undefined,
  targetLocale: string,
): boolean {
  return (
    typeof sourceLocale === 'string' &&
    baseLocale(sourceLocale) === baseLocale(targetLocale)
  );
}

function assertSupportedLocale(
  locale: string,
): asserts locale is TranslationTargetLocale {
  if (!(TRANSLATION_TARGET_LOCALES as readonly string[]).includes(locale)) {
    throw new AppError(400, 'bad_request', 'Unsupported target locale');
  }
}

function notFound(): AppError {
  return new AppError(404, 'not_found', 'Not found');
}

/** A note over several lines keeps its lines; as an instruction it would become one sentence. */
const noteMode = (note: string | null): TranslationMode =>
  note?.trim().includes('\n') ? 'document' : 'instruction';

/**
 * Loads the current authored source and its locale metadata, asserting family
 * ownership. A row from another household is indistinguishable from missing.
 */
export async function loadSourceField(
  db: Database,
  familyId: string,
  ref: TranslationFieldRef,
): Promise<SourceField> {
  switch (ref.entityType) {
    case 'task': {
      const [row] = await db
        .select()
        .from(tasks)
        .where(eq(tasks.id, ref.entityId))
        .limit(1);
      if (!row) throw notFound();
      assertFamily(row.familyId, familyId);
      return {
        source: ref.field === 'title' ? row.title : (row.note ?? ''),
        sourceLocale:
          ref.field === 'title' ? row.titleLocale : row.noteLocale,
        mode: ref.field === 'title' ? 'label' : noteMode(row.note),
      };
    }
    case 'routine': {
      const [row] = await db
        .select()
        .from(routines)
        .where(eq(routines.id, ref.entityId))
        .limit(1);
      if (!row) throw notFound();
      assertFamily(row.familyId, familyId);
      return {
        source:
          ref.field === 'title' ? row.title : (row.description ?? ''),
        sourceLocale:
          ref.field === 'title'
            ? row.titleLocale
            : row.descriptionLocale,
        mode: ref.field === 'title' ? 'label' : noteMode(row.description),
      };
    }
    case 'page': {
      const [row] = await db
        .select()
        .from(pages)
        .where(eq(pages.id, ref.entityId))
        .limit(1);
      if (!row) throw notFound();
      assertFamily(row.familyId, familyId);
      return {
        source:
          ref.field === 'title'
            ? row.title
            : ref.field === 'location'
              ? (row.location ?? '')
              : row.content,
        sourceLocale:
          ref.field === 'title'
            ? row.titleLocale
            : ref.field === 'location'
              ? row.locationLocale
              : row.contentLocale,
        mode: ref.field === 'content' ? 'document' : 'label',
      };
    }
    case 'groceryItem': {
      const [row] = await db
        .select()
        .from(groceryItems)
        .where(eq(groceryItems.id, ref.entityId))
        .limit(1);
      if (!row) throw notFound();
      assertFamily(row.familyId, familyId);
      return {
        source: row.name,
        sourceLocale: row.nameLocale,
        mode: 'label',
      };
    }
    case 'recipe': {
      const [row] = await db
        .select()
        .from(recipes)
        .where(eq(recipes.id, ref.entityId))
        .limit(1);
      if (!row) throw notFound();
      assertFamily(row.familyId, familyId);
      return {
        source: ref.field === 'title' ? row.title : (row.notes ?? ''),
        sourceLocale:
          ref.field === 'title' ? row.titleLocale : row.notesLocale,
        mode: ref.field === 'title' ? 'label' : 'document',
      };
    }
    case 'recipeIngredient': {
      const [row] = await db
        .select()
        .from(recipeIngredients)
        .where(eq(recipeIngredients.id, ref.entityId))
        .limit(1);
      if (!row) throw notFound();
      assertFamily(row.familyId, familyId);
      return {
        source: row.text,
        sourceLocale: row.sourceLocale,
        mode: 'ingredient',
      };
    }
    case 'recipeStep': {
      const [row] = await db
        .select()
        .from(recipeSteps)
        .where(eq(recipeSteps.id, ref.entityId))
        .limit(1);
      if (!row) throw notFound();
      assertFamily(row.familyId, familyId);
      return {
        source: row.text,
        sourceLocale: row.sourceLocale,
        mode: 'instruction',
      };
    }
  }
}

function refFromRow(row: ContentTranslationRow): TranslationFieldRef | null {
  switch (row.entityType) {
    case 'task':
      return row.field === 'title' || row.field === 'note'
        ? { entityType: 'task', entityId: row.entityId, field: row.field }
        : null;
    case 'routine':
      return row.field === 'title' || row.field === 'description'
        ? {
            entityType: 'routine',
            entityId: row.entityId,
            field: row.field,
          }
        : null;
    case 'page':
      return row.field === 'title' ||
        row.field === 'content' ||
        row.field === 'location'
        ? { entityType: 'page', entityId: row.entityId, field: row.field }
        : null;
    case 'groceryItem':
      return row.field === 'name'
        ? {
            entityType: 'groceryItem',
            entityId: row.entityId,
            field: 'name',
          }
        : null;
    case 'recipe':
      return row.field === 'title' || row.field === 'notes'
        ? { entityType: 'recipe', entityId: row.entityId, field: row.field }
        : null;
    case 'recipeIngredient':
      return row.field === 'text'
        ? {
            entityType: 'recipeIngredient',
            entityId: row.entityId,
            field: 'text',
          }
        : null;
    case 'recipeStep':
      return row.field === 'text'
        ? {
            entityType: 'recipeStep',
            entityId: row.entityId,
            field: 'text',
          }
        : null;
    default:
      return null;
  }
}

function claimFromRow(row: ContentTranslationRow): TranslationClaim | null {
  const ref = refFromRow(row);
  if (!ref) return null;
  return {
    translationId: row.id,
    familyId: row.familyId,
    ref,
    targetLocale: row.targetLocale,
    sourceHash: row.sourceHash,
    generation: row.generation,
  };
}

async function findTranslation(
  db: Database,
  familyId: string,
  ref: TranslationFieldRef,
  targetLocale: string,
): Promise<ContentTranslationRow | null> {
  const [row] = await db
    .select()
    .from(contentTranslations)
    .where(
      and(
        eq(contentTranslations.familyId, familyId),
        eq(contentTranslations.entityType, ref.entityType),
        eq(contentTranslations.entityId, ref.entityId),
        eq(contentTranslations.field, ref.field),
        eq(contentTranslations.targetLocale, targetLocale),
      ),
    )
    .limit(1);
  return row ?? null;
}

/**
 * Read-through cache lookup. It never writes and never calls the provider;
 * callers show authored source immediately and request missing fields
 * separately. Cached values remain readable when the gate is off.
 */
export async function readTranslations(
  db: Database,
  userId: string,
  input: TranslationReadRequest,
): Promise<TranslationReadResponse> {
  const { profile, familyId } = await requireActiveFamily(db, userId);
  const targetLocale = input.targetLocale ?? profile.locale;
  assertSupportedLocale(targetLocale);
  const enabled = profile.autoTranslateEnabled === true;

  const results: TranslationFieldResult[] = [];
  for (const ref of input.fields) {
    const current = await loadSourceField(db, familyId, ref);
    if (!current.source.trim()) {
      results.push({ ...ref, state: 'missing' });
      continue;
    }
    if (localesMatch(current.sourceLocale, targetLocale)) {
      results.push({ ...ref, state: 'source_is_target' });
      continue;
    }

    const hash = sourceHash(current.source);
    const row = await findTranslation(db, familyId, ref, targetLocale);
    if (!row || row.sourceHash !== hash) {
      results.push({ ...ref, state: 'missing' });
      continue;
    }
    if (row.status === 'ready' && row.translatedText) {
      results.push({
        ...ref,
        state: 'ready',
        translatedText: row.translatedText,
      });
    } else if (row.status === 'failed') {
      results.push({
        ...ref,
        state: 'failed',
        ...(row.retryAfter !== null ? { retryAfter: row.retryAfter } : {}),
      });
    } else if (row.status === 'source_is_target') {
      results.push({ ...ref, state: 'source_is_target' });
    } else {
      // `pending` is not a display state: source stays visible meanwhile.
      results.push({ ...ref, state: 'missing' });
    }
  }

  return { enabled, results };
}

/**
 * Claims missing/stale fields and processes the first bounded batch inline.
 * The unique cache key plus a conditional atomic upsert make concurrent calls
 * idempotent: only one caller can renew a lease per generation.
 */
export async function requestTranslations(
  db: Database,
  userId: string,
  input: TranslationRequest,
  deps: TranslationServiceDeps = {},
): Promise<TranslationRequestResponse> {
  const { profile, familyId } = await requireActiveFamily(db, userId);
  const targetLocale = input.targetLocale ?? profile.locale;
  assertSupportedLocale(targetLocale);
  if (!input.asked && profile.autoTranslateEnabled !== true) {
    return { enabled: false, accepted: [] };
  }
  requireAiConsent(profile);

  const now = deps.now?.() ?? Date.now();
  const accepted: TranslationFieldRef[] = [];
  const claims: TranslationClaim[] = [];

  for (const ref of input.fields) {
    const current = await loadSourceField(db, familyId, ref);
    if (!current.source.trim()) continue;
    if (localesMatch(current.sourceLocale, targetLocale)) continue;

    const hash = sourceHash(current.source);
    const leaseExpiresAt = now + TRANSLATION_LEASE_MS;
    const [row] = await db
      .insert(contentTranslations)
      .values({
        id: randomUUID(),
        familyId,
        entityType: ref.entityType,
        entityId: ref.entityId,
        field: ref.field,
        targetLocale,
        sourceHash: hash,
        generation: 1,
        status: 'pending',
        detectedSourceLocale: null,
        normalizedSource: null,
        translatedText: null,
        provider: null,
        model: null,
        errorCode: null,
        retryAfter: null,
        leaseExpiresAt,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [
          contentTranslations.familyId,
          contentTranslations.entityType,
          contentTranslations.entityId,
          contentTranslations.field,
          contentTranslations.targetLocale,
        ],
        set: {
          sourceHash: hash,
          generation: sqlGenerationIncrement(),
          status: 'pending',
          detectedSourceLocale: null,
          normalizedSource: null,
          translatedText: null,
          provider: null,
          model: null,
          errorCode: null,
          retryAfter: null,
          leaseExpiresAt,
          updatedAt: now,
        },
        // A fresh ready/source_is_target row or an active lease is left alone.
        setWhere: sqlClaimable(hash, now),
      })
      .returning();

    if (!row) continue;
    const claim = claimFromRow(row);
    if (!claim) continue;
    accepted.push(ref);
    claims.push(claim);
  }

  if (claims.length > 0) {
    const inlineLimit = Math.max(
      1,
      Math.min(deps.inlineLimit ?? MAX_INLINE_CLAIMS, MAX_PROVIDER_BATCH),
    );
    await processClaims(db, claims.slice(0, inlineLimit), deps);
  }

  return { enabled: true, accepted };
}

/** Drizzle helpers kept out of the main flow for readability. */
function sqlGenerationIncrement() {
  return sql`${contentTranslations.generation} + 1`;
}

function sqlClaimable(hash: string, now: number) {
  return sql`(
    ${contentTranslations.sourceHash} <> ${hash}
    OR (
      ${contentTranslations.status} = 'pending'
      AND ${contentTranslations.leaseExpiresAt} <= ${now}
    )
    OR (
      ${contentTranslations.status} = 'failed'
      AND (
        ${contentTranslations.retryAfter} IS NULL
        OR ${contentTranslations.retryAfter} <= ${now}
      )
    )
  )`;
}

interface LoadedClaim {
  claim: TranslationClaim;
  current: SourceField;
  protectedText: ProtectedText;
  providerId: string;
}

function providerBatches(items: LoadedClaim[]): LoadedClaim[][] {
  const batches: LoadedClaim[][] = [];
  let characters = 0;
  for (const item of items) {
    const size = item.protectedText.text.length;
    const last = batches.at(-1);
    if (
      !last ||
      last.length === MAX_PROVIDER_BATCH ||
      characters + size > MAX_PROVIDER_CHARACTERS
    ) {
      batches.push([item]);
      characters = size;
    } else {
      last.push(item);
      characters += size;
    }
  }
  return batches;
}

/**
 * Processes explicit claims, rechecking generation, hash, and family before any
 * write. Provider failures become `failed` rows with a cooldown; they never
 * throw back into the request path.
 */
export async function processClaims(
  db: Database,
  claims: TranslationClaim[],
  deps: TranslationServiceDeps = {},
): Promise<ProcessTranslationResult> {
  if (claims.length === 0) return { ...EMPTY_RESULT };
  const translate = deps.translate ?? translateBatch;
  const now = deps.now?.() ?? Date.now();
  const result: ProcessTranslationResult = {
    ...EMPTY_RESULT,
    claimed: claims.length,
  };

  const loaded: LoadedClaim[] = [];

  for (const claim of claims) {
    const [row] = await db
      .select()
      .from(contentTranslations)
      .where(eq(contentTranslations.id, claim.translationId))
      .limit(1);
    if (
      !row ||
      row.status !== 'pending' ||
      row.sourceHash !== claim.sourceHash ||
      row.generation !== claim.generation
    ) {
      result.skipped += 1;
      continue;
    }

    let current: SourceField;
    try {
      current = await loadSourceField(db, claim.familyId, claim.ref);
    } catch {
      result.skipped += 1;
      continue;
    }
    if (!current.source.trim()) {
      result.skipped += 1;
      continue;
    }
    if (sourceHash(current.source) !== claim.sourceHash) {
      // Source edited after the claim; a later request claims the new hash.
      result.skipped += 1;
      continue;
    }
    if (localesMatch(current.sourceLocale, claim.targetLocale)) {
      const written = await completeClaim(
        db,
        claim,
        {
          status: 'source_is_target',
          detectedSourceLocale: current.sourceLocale ?? baseLocale(claim.targetLocale),
          provider: 'source',
          model: 'none',
        },
        now,
      );
      if (written) result.sourceIsTarget += 1;
      else result.skipped += 1;
      continue;
    }

    loaded.push({
      claim,
      current,
      protectedText: protectTranslatableText(current.source),
      providerId: `field-${loaded.length}`,
    });
  }

  const translateLoaded = async (batch: LoadedClaim[]) => {
    let providerResults: TranslationProviderResult[];
    try {
      providerResults = await translate(
        batch.map((item) => ({
          id: item.providerId,
          text: item.protectedText.text,
          targetLocale: item.claim.targetLocale,
          mode: item.current.mode,
        })),
      );
    } catch (error) {
      const errorCode =
        error instanceof ProviderError
          ? error.code
          : 'translation_processing_failed';
      for (const item of batch) {
        const written = await completeClaim(
          db,
          item.claim,
          { status: 'failed', errorCode },
          now,
        );
        if (written) result.failed += 1;
        else result.skipped += 1;
      }
      return;
    }

    const byId = new Map(
      providerResults.map((providerResult) => [
        providerResult.id,
        providerResult,
      ]),
    );
    for (const item of batch) {
      const providerResult = byId.get(item.providerId);
      let completion: TranslationCompletion;
      if (!providerResult) {
        completion = {
          status: 'failed',
          errorCode: 'provider_missing_result',
        };
      } else {
        try {
          if (providerResult.sourceIsTarget) {
            completion = {
              status: 'source_is_target',
              detectedSourceLocale: providerResult.detectedSourceLocale,
              provider: providerResult.provider,
              model: providerResult.model,
            };
          } else {
            completion = {
              status: 'ready',
              detectedSourceLocale: providerResult.detectedSourceLocale,
              normalizedSource: restoreTranslatedText(
                providerResult.normalizedSource,
                item.protectedText,
              ),
              translatedText: restoreTranslatedText(
                providerResult.translatedText,
                item.protectedText,
              ),
              provider: providerResult.provider,
              model: providerResult.model,
            };
          }
        } catch {
          completion = {
            status: 'failed',
            errorCode: 'protected_content_changed',
          };
        }
      }

      const written = await completeClaim(db, item.claim, completion, now);
      if (!written) {
        result.skipped += 1;
      } else if (completion.status === 'ready') {
        result.ready += 1;
      } else if (completion.status === 'source_is_target') {
        result.sourceIsTarget += 1;
      } else {
        result.failed += 1;
      }
    }
  };
  await Promise.all(providerBatches(loaded).map(translateLoaded));

  return result;
}

async function completeClaim(
  db: Database,
  claim: TranslationClaim,
  completion: TranslationCompletion,
  now: number,
): Promise<boolean> {
  const [row] = await db
    .select()
    .from(contentTranslations)
    .where(eq(contentTranslations.id, claim.translationId))
    .limit(1);
  if (
    !row ||
    row.status !== 'pending' ||
    row.sourceHash !== claim.sourceHash ||
    row.generation !== claim.generation
  ) {
    return false;
  }

  try {
    const current = await loadSourceField(db, claim.familyId, claim.ref);
    if (sourceHash(current.source) !== claim.sourceHash) return false;
  } catch {
    return false;
  }

  const common = {
    status: completion.status,
    updatedAt: now,
    leaseExpiresAt: null,
    retryAfter:
      completion.status === 'failed' ? now + TRANSLATION_RETRY_MS : null,
    errorCode: completion.status === 'failed' ? completion.errorCode : null,
    detectedSourceLocale:
      completion.status === 'failed'
        ? null
        : completion.detectedSourceLocale,
    normalizedSource:
      completion.status === 'ready' ? completion.normalizedSource : null,
    translatedText:
      completion.status === 'ready' ? completion.translatedText : null,
    provider: completion.status === 'failed' ? null : completion.provider,
    model: completion.status === 'failed' ? null : completion.model,
  };

  const written = await db
    .update(contentTranslations)
    .set(common)
    .where(
      and(
        eq(contentTranslations.id, claim.translationId),
        eq(contentTranslations.status, 'pending'),
        eq(contentTranslations.sourceHash, claim.sourceHash),
        eq(contentTranslations.generation, claim.generation),
      ),
    )
    .returning({ id: contentTranslations.id });
  return written.length > 0;
}

/**
 * Cron entry point for the L5 lane. Drains at most `limit` pending rows whose
 * lease has expired (or that were created without one).
 */
export async function processPendingTranslations(
  db: Database,
  options: { limit?: number } = {},
  deps: TranslationServiceDeps = {},
): Promise<ProcessTranslationResult> {
  const limit = Math.max(1, Math.min(options.limit ?? 5, 40));
  const now = deps.now?.() ?? Date.now();
  const rows = await db
    .select()
    .from(contentTranslations)
    .where(
      and(
        eq(contentTranslations.status, 'pending'),
        or(
          isNull(contentTranslations.leaseExpiresAt),
          lte(contentTranslations.leaseExpiresAt, now),
        ),
      ),
    )
    .orderBy(asc(contentTranslations.updatedAt))
    .limit(limit);

  const claims: TranslationClaim[] = [];
  for (const row of rows) {
    const claim = claimFromRow(row);
    if (claim) claims.push(claim);
  }
  if (claims.length === 0) return { ...EMPTY_RESULT };
  return processClaims(db, claims, deps);
}

/** Polling aggregate for the app-level translation indicator. */
export async function getTranslationActivity(
  db: Database,
  userId: string,
  targetLocaleInput?: string,
): Promise<TranslationActivityResponse> {
  const { profile, familyId } = await requireActiveFamily(db, userId);
  if (profile.autoTranslateEnabled !== true) {
    return {
      enabled: false,
      pending: false,
      counts: { pending: 0, ready: 0, failed: 0, sourceIsTarget: 0 },
    };
  }
  const targetLocale = targetLocaleInput ?? profile.locale;
  assertSupportedLocale(targetLocale);

  const rows = await db
    .select({
      status: contentTranslations.status,
      total: count(),
    })
    .from(contentTranslations)
    .where(
      and(
        eq(contentTranslations.familyId, familyId),
        eq(contentTranslations.targetLocale, targetLocale),
      ),
    )
    .groupBy(contentTranslations.status);

  const counts = { pending: 0, ready: 0, failed: 0, sourceIsTarget: 0 };
  for (const row of rows) {
    const total = Number(row.total);
    if (row.status === 'pending') counts.pending = total;
    else if (row.status === 'ready') counts.ready = total;
    else if (row.status === 'failed') counts.failed = total;
    else if (row.status === 'source_is_target') counts.sourceIsTarget = total;
  }

  const now = Date.now();
  const [active] = await db
    .select({ id: contentTranslations.id })
    .from(contentTranslations)
    .where(
      and(
        eq(contentTranslations.familyId, familyId),
        eq(contentTranslations.targetLocale, targetLocale),
        eq(contentTranslations.status, 'pending'),
        gt(contentTranslations.leaseExpiresAt, now),
      ),
    )
    .limit(1);

  return {
    enabled: true,
    pending: active !== undefined,
    counts,
  };
}
