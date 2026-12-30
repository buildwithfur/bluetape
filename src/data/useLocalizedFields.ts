import { useEffect, useMemo } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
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

type TranslationRef = {
  entityType: LocalizedField['entityType']
  entityId: string
  field: LocalizedField['field']
}

interface TranslationResult {
  entityType: LocalizedField['entityType']
  entityId: string
  field: LocalizedField['field']
  state: 'ready' | 'missing' | 'failed' | 'source_is_target'
  translatedText?: string
  retryAfter?: number
}

interface TranslationReadResponse {
  enabled: boolean
  results: TranslationResult[]
}

interface TranslationActivityResponse {
  enabled: boolean
  pending: boolean
  counts: {
    pending: number
    ready: number
    failed: number
    sourceIsTarget: number
  }
}

function fieldKey(field: Pick<LocalizedField, 'entityType' | 'entityId' | 'field'>) {
  return `${field.entityType}:${field.entityId}:${field.field}`
}

export function useLocalizedFields(fields: LocalizedField[], targetLocale?: SupportedLocale) {
  const profile = useCurrentProfile()
  const locale =
    targetLocale ??
    (profile?.locale && isSupportedLocale(profile.locale) ? profile.locale : undefined)
  const enabled = profile?.autoTranslateEnabled === true && locale !== undefined
  const stableKey = fields
    .map((item) => `${fieldKey(item)}:${item.source}`)
    .join('\u0000')
  const refs = useMemo(
    () =>
      fields.map(({ entityType, entityId, field }) => ({
        entityType,
        entityId,
        field,
      })) as TranslationRef[],
    // Source participates in identity so an edit immediately refreshes display.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stableKey],
  )

  const query = useQuery({
    queryKey: ['translations', 'read', locale, stableKey],
    queryFn: () =>
      apiClient.post<TranslationReadResponse>('/api/v1/translations/read', {
        fields: refs,
        targetLocale: locale,
      }),
    enabled: enabled && locale !== undefined && refs.length > 0,
    staleTime: 15_000,
  })

  const request = useMutation({
    mutationFn: () =>
      apiClient.post<{ enabled: boolean; accepted: TranslationRef[] }>(
        '/api/v1/translations/request',
        { fields: refs, targetLocale: locale },
      ),
  })
  const response = query.data
  const hasMissingTranslation = response?.results.some(
    (result) => result.state === 'missing',
  )
  const nextRetryAfter = response?.results.reduce<number | undefined>(
    (earliest, result) => {
      if (result.state !== 'failed' || !result.retryAfter) return earliest
      return earliest === undefined
        ? result.retryAfter
        : Math.min(earliest, result.retryAfter)
    },
    undefined,
  )

  useEffect(() => {
    if (!enabled || refs.length === 0) return
    if (hasMissingTranslation) {
      request.mutate()
      return
    }
    if (!nextRetryAfter) return
    const timeout = window.setTimeout(() => {
      request.mutate()
    }, Math.max(0, nextRetryAfter - Date.now()) + 50)
    return () => window.clearTimeout(timeout)
    // Mutation identity is stable per render; refs are captured by mutationFn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, hasMissingTranslation, locale, nextRetryAfter, stableKey])

  const results = new Map(
    response?.results.map((result) => [fieldKey(result), result]),
  )

  return {
    enabled,
    /** The cache is still loading, but source text is shown immediately. */
    isLoading: enabled && refs.length > 0 && query.isPending,
    textFor(field: LocalizedField) {
      const result = results.get(fieldKey(field))
      return result?.state === 'ready' && result.translatedText
        ? result.translatedText
        : field.source
    },
    hasTranslation(field: Omit<LocalizedField, 'source'>) {
      return results.get(fieldKey(field))?.state === 'ready'
    },
  }
}

/** Observes existing work only; visible content is what creates jobs. */
export function useTranslationActivity() {
  const profile = useCurrentProfile()
  const enabled = profile?.autoTranslateEnabled === true
  const query = useQuery({
    queryKey: ['translations', 'activity', profile?.locale],
    queryFn: () =>
      apiClient.get<TranslationActivityResponse>('/api/v1/translations/activity', {
        query: { targetLocale: profile?.locale },
      }),
    enabled,
    refetchInterval: 2000,
    refetchIntervalInBackground: false,
  })
  return query.data
}

/** Compatibility wrapper for the task screens shipped before recipes. */
export function useLocalizedTaskFields(fields: LocalizedTaskField[]) {
  const localized = useLocalizedFields(fields)
  return {
    enabled: localized.enabled,
    textFor(entityId: Id<'tasks'>, field: 'title' | 'note', source: string) {
      return localized.textFor({ entityType: 'task', entityId, field, source })
    },
    hasTranslation(entityId: Id<'tasks'>, field: 'title' | 'note') {
      return localized.hasTranslation({ entityType: 'task', entityId, field })
    },
  }
}
