import { keepPreviousData, useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  MAX_TRANSLATION_FIELDS,
  TRANSLATION_BATCH,
  type TranslationFieldRef,
  type TranslationReadResponse,
  type TranslationRequestResponse,
} from '@bluetape/core/contracts'
import type { Id } from '@/data/hooks'
import { useCurrentProfile } from '@/data/hooks'
import { apiClient } from '@/data/api'
import { isSupportedLocale, type SupportedLocale } from '@/i18n'

export type LocalizedField =
  | { entityType: 'task'; entityId: Id<'tasks'>; field: 'title' | 'note'; source: string }
  | { entityType: 'routine'; entityId: Id<'routines'>; field: 'title' | 'description'; source: string }
  | { entityType: 'page'; entityId: Id<'pages'>; field: 'title' | 'content' | 'location'; source: string }
  | { entityType: 'groceryItem'; entityId: Id<'groceryItems'>; field: 'name'; source: string }
  | { entityType: 'recipe'; entityId: Id<'recipes'>; field: 'title' | 'notes'; source: string }
  | { entityType: 'recipeIngredient'; entityId: Id<'recipeIngredients'>; field: 'text'; source: string }
  | { entityType: 'recipeStep'; entityId: Id<'recipeSteps'>; field: 'text'; source: string }

export type LocalizedTaskField = Extract<LocalizedField, { entityType: 'task' }>

/** What is known so far, and whether more is being translated. */
interface Translations {
  texts: ReadonlyMap<string, string>
  translating: boolean
}

/** A new translation can take the server this long. */
const SLOW_TIME_LIMIT_MS = 70_000
/** How many batches of new translations are asked for at once. */
const BATCHES_AT_ONCE = 3
const TRANSLATIONS = ['translations'] as const

function fieldKey(field: Pick<LocalizedField, 'entityType' | 'entityId' | 'field'>) {
  return `${field.entityType}:${field.entityId}:${field.field}`
}

function inGroups<T>(items: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size),
  )
}

/** Translations that already exist. Reading them never pays for new ones. */
async function readTranslations(
  refs: TranslationFieldRef[],
  targetLocale: string,
  signal: AbortSignal,
) {
  const pages = await Promise.all(
    inGroups(refs, MAX_TRANSLATION_FIELDS).map((fields) =>
      apiClient.post<TranslationReadResponse>(
        '/api/v1/translations/read',
        { fields, targetLocale },
        { signal },
      ),
    ),
  )
  return pages.flatMap((page) => page.results)
}

/**
 * The family's own words in the reader's language. What has no translation yet
 * is translated only for someone who allows AI.
 */
export function useLocalizedFields(fields: LocalizedField[], targetLocale?: SupportedLocale) {
  const queryClient = useQueryClient()
  const profile = useCurrentProfile()
  const allowed = profile?.aiConsent === true
  const locale =
    targetLocale ??
    (profile?.locale && isSupportedLocale(profile.locale) ? profile.locale : undefined)
  const sources = fields.map((item) => `${fieldKey(item)}:${item.source}`)
  const queryKey = [...TRANSLATIONS, locale, allowed, sources.join('\u0000')]

  const { data } = useQuery({
    queryKey,
    queryFn: async ({ signal }): Promise<Translations> => {
      const refs = fields.map(
        ({ entityType, entityId, field }) => ({ entityType, entityId, field }) as TranslationFieldRef,
      )
      const texts = new Map<string, string>()
      const read = async (wanted: TranslationFieldRef[]) => {
        const results = await readTranslations(wanted, locale!, signal)
        for (const result of results) {
          if (result.state === 'ready' && result.translatedText) {
            texts.set(fieldKey(result as TranslationFieldRef), result.translatedText)
          }
        }
        const missing = new Set(
          results
            .filter(({ state }) => state === 'missing' || state === 'failed')
            .map((result) => fieldKey(result as TranslationFieldRef)),
        )
        return wanted.filter((ref) => missing.has(fieldKey(ref)))
      }

      const missing = await read(refs)
      if (!allowed) return { texts, translating: false }
      for (const batch of inGroups(inGroups(missing, TRANSLATION_BATCH), BATCHES_AT_ONCE)) {
        // What is ready shows while the rest is on its way.
        queryClient.setQueryData<Translations>(queryKey, {
          texts: new Map(texts),
          translating: true,
        })
        await Promise.all(
          batch.map((group) =>
            apiClient.post<TranslationRequestResponse>(
              '/api/v1/translations/request',
              { fields: group, targetLocale: locale, asked: true },
              { signal, timeLimitMs: SLOW_TIME_LIMIT_MS },
            ),
          ),
        )
        await read(batch.flat())
      }
      return { texts, translating: false }
    },
    enabled: locale !== undefined && fields.length > 0,
    // An older text keeps its translation while a new one beside it gets its own.
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
    retry: false,
  })

  return {
    textFor: (field: LocalizedField) => data?.texts.get(fieldKey(field)) ?? field.source,
    hasTranslation: (field: Omit<LocalizedField, 'source'>) =>
      data?.texts.has(fieldKey(field)) === true,
  }
}

/** Whether anything on screen is being translated right now. */
export function useIsTranslating(): boolean {
  return (
    useIsFetching({
      queryKey: TRANSLATIONS,
      predicate: ({ state }) => (state.data as Translations | undefined)?.translating === true,
    }) > 0
  )
}

/** Compatibility wrapper for the task screens shipped before recipes. */
export function useLocalizedTaskFields(fields: LocalizedTaskField[]) {
  const localized = useLocalizedFields(fields)
  return {
    textFor(entityId: Id<'tasks'>, field: 'title' | 'note', source: string) {
      return localized.textFor({ entityType: 'task', entityId, field, source })
    },
    hasTranslation(entityId: Id<'tasks'>, field: 'title' | 'note') {
      return localized.hasTranslation({ entityType: 'task', entityId, field })
    },
  }
}
