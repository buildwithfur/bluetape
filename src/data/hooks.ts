/** React data hooks — wired to the new HTTP API via TanStack Query.

 Every exported name and signature in this module is the web compatibility
 contract (`PLAN.md` §5–§6). Components keep using doc-shaped objects with
 `_id` fields; this module maps the camelCase API DTOs onto those shapes and
 owns query keys, polling, and optimistic caching.

 The active family and role are derived server-side from the authenticated
 caller's profile, so requests never carry a family ID.
*/
import { useEffect, useMemo, useRef } from 'react'
import {
  useQuery,
  useQueryClient,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query'
import { AI_CONSENT_VERSION } from '@bluetape/core/contracts'
import type {
  ApiKey as ApiKeyDto,
  EnsureProfileInput,
  FamilyDetail,
  FamilyMember,
  FamilySummary,
  GroceryItem,
  Page,
  PageType,
  Profile,
  Recipe,
  RecipeDetail,
  RecipeImportDetail,
  RecipeImportJob,
  RecipeIngredient,
  RecipeSection,
  RecipeStep,
  Routine,
  RoutineCompletion,
  RoutineFrequency,
  SearchResponse,
  SyncResponse,
  SyncRoutine,
  Task,
  UpcomingItem,
} from '@bluetape/core/contracts'
import { AppError } from '@bluetape/core/api'
import { apiClient, fileUrl, uploadFileBytes } from '@/data/api'
import { todayInSG } from '@/lib/date'
import { useSession } from '@/auth/AuthProvider'
import { useCurrentSGDate } from '@/hooks/useCurrentSGDate'

// ─── Branded IDs + component document shapes ──────────────────────────

/**
 * A table-scoped string ID. The brand is optional so route params and plain
 * strings stay assignable, matching the old Convex `Id<'table'>` ergonomics.
 */
export type Id<TTable extends string = string> = string & {
  readonly __table?: TTable
}

export type FamilyRole = 'owner' | 'admin' | 'user'

export interface UserDoc {
  _id: Id<'users'>
}

export interface StorageDoc {
  _id: Id<'_storage'>
}

export interface ProfileDoc {
  _id: Id<'userProfiles'>
  userId: Id<'users'>
  displayName: string
  locale: string
  timezone: string
  currentFamilyId?: Id<'families'>
  /** Whether their text may go to AI. */
  aiConsent: boolean
  /** Whether they, or whoever made their login, agreed to the age rule. */
  ageConfirmed: boolean
  username?: string
}

export interface FamilySummaryDoc {
  _id: Id<'families'>
  name: string
  ownerUserId: Id<'users'>
  createdAt: number
  role: FamilyRole
  displayName: string
  current: boolean
}

export interface FamilyDetailDoc extends FamilySummaryDoc {
  inviteToken?: string
  ownerLocale: string
}

export interface FamilyMemberDoc {
  _id: Id<'familyMembers'>
  familyId: Id<'families'>
  userId: Id<'users'>
  role: FamilyRole
  displayName: string
  joinedAt: number
  invitedBy?: Id<'users'>
  username?: string
  isOwner: boolean
  you: boolean
}

export interface ApiKeyDoc {
  _id: Id<'apiKeys'>
  label?: string
  createdAt: number
}

export interface PageDoc {
  _id: Id<'pages'>
  _creationTime: number
  familyId: Id<'families'>
  title: string
  titleLocale?: string
  slug: string
  type: PageType
  content: string
  contentLocale?: string
  location?: string
  locationLocale?: string
  photoId?: Id<'_storage'>
  thumbnailPhotoId?: Id<'_storage'>
  pinnedToToday?: boolean
  createdBy: Id<'users'> | null
  updatedBy: Id<'users'> | null
  updatedAt: number
}

export interface PageCatalogItem {
  _id: Id<'pages'>
  _creationTime: number
  title: string
  slug: string
  type: PageType
  photoUrl: string | null
}

export interface PageTitleDoc {
  id: Id<'pages'> | Id<'recipes'>
  title: string
  slug?: string
  type: PageType | 'recipe'
}

export interface WikiTargetDoc {
  id: Id<'pages'> | Id<'recipes'>
  type: PageType | 'recipe'
  slug?: string
  title: string
}

export type Frequency = RoutineFrequency

export interface RoutineDoc {
  _id: Id<'routines'>
  familyId: Id<'families'>
  title: string
  titleLocale?: string
  description?: string
  descriptionLocale?: string
  frequency: Frequency
  dayOfWeek?: number
  dayOfMonth?: number
  pageId?: Id<'pages'>
  sortOrder: number
  isActive: boolean
  createdBy: Id<'users'> | null
}

export interface SyncRoutineDoc extends RoutineDoc {
  isDone: boolean
  completedBy: Id<'users'> | null
}

export interface RoutineCompletionDoc {
  _id: Id<'routineCompletions'>
  familyId: Id<'families'>
  routineId: Id<'routines'>
  date: string
  completedBy: Id<'users'> | null
}

export interface TaskDoc {
  _id: Id<'tasks'>
  familyId: Id<'families'>
  title: string
  titleLocale?: string
  note?: string
  noteLocale?: string
  status: 'pending' | 'done'
  dueDate?: string
  createdBy: Id<'users'> | null
  completedAt?: number
  createdAt: number
}

export interface GroceryItemDoc {
  _id: Id<'groceryItems'>
  familyId: Id<'families'>
  name: string
  nameLocale?: string
  count?: number
  quantity?: string
  status: 'pending' | 'bought'
  addedBy: Id<'users'> | null
  boughtAt?: number
  boughtBy?: Id<'users'>
  createdAt: number
}

export interface RecipeIngredientDoc {
  _id: Id<'recipeIngredients'>
  familyId: Id<'families'>
  recipeId: Id<'recipes'>
  section?: string
  text: string
  sourceLocale?: string
  sortOrder: number
}

export interface RecipeStepDoc {
  _id: Id<'recipeSteps'>
  familyId: Id<'families'>
  recipeId: Id<'recipes'>
  section?: string
  text: string
  sourceLocale?: string
  sortOrder: number
}

export interface RecipeDoc {
  _id: Id<'recipes'>
  familyId: Id<'families'>
  title: string
  titleLocale?: string
  status: 'draft' | 'published'
  sourceUrl: string
  normalizedSourceUrl: string
  sourceType: 'tiktok' | 'instagram' | 'youtube' | 'website'
  sourceDomain: string
  sourceName?: string
  sourceImageUrl?: string
  sourceImageStorageId?: Id<'_storage'>
  sourceLanguage?: string
  notes?: string
  notesLocale?: string
  ingredientCount: number
  stepCount: number
  createdBy: Id<'users'> | null
  updatedBy: Id<'users'> | null
  createdAt: number
  updatedAt: number
  reviewedAt?: number
  manuallyEditedAt?: number
}

export interface RecipeSectionDoc {
  name: string
  ingredients: RecipeIngredientDoc[]
  steps: RecipeStepDoc[]
}

export interface RecipeDetailDoc {
  recipe: RecipeDoc
  ingredients: RecipeIngredientDoc[]
  steps: RecipeStepDoc[]
  sections: RecipeSectionDoc[]
  canManage: boolean
}

export interface RecipeImportJobDoc {
  _id: Id<'recipeImportJobs'>
  familyId: Id<'families'>
  recipeId: Id<'recipes'>
  sourceUrl: string
  normalizedSourceUrl: string
  sourceType: 'tiktok' | 'instagram' | 'youtube' | 'website'
  sourceDomain: string
  targetLocale?: string
  pipelineVersion?: number
  createdBy: Id<'users'> | null
  status: 'queued' | 'processing' | 'needs_review' | 'failed' | 'published'
  stage:
    | 'queued'
    | 'reading_source'
    | 'reading_caption'
    | 'transcribing'
    | 'extracting_recipe'
    | 'needs_review'
    | 'failed'
    | 'published'
  attemptCount: number
  lastErrorCode?: string
  lastErrorMessage?: string
  createdAt: number
  updatedAt: number
}

export interface RecipeImportDetailDoc {
  job: RecipeImportJobDoc
  recipe: RecipeDoc
  sections: RecipeSectionDoc[]
}

export interface InviteFamilyDoc {
  _id: Id<'families'>
  familyId: Id<'families'>
  name: string
  isMember: boolean
}

export interface TodayData {
  date: string
  profile: ProfileDoc
  family: { _id: Id<'families'>; name: string }
  role: FamilyRole
  routines: SyncRoutineDoc[]
  tasks: TaskDoc[]
  completions: RoutineCompletionDoc[]
  pinnedRules: PageDoc[]
  shopping: GroceryItemDoc[]
}

export interface SearchRecipeHit {
  _id: Id<'recipes'>
  title: string
  status: 'draft' | 'published'
  sourceDomain: string
  sourceName?: string
  sourceImageStorageId?: Id<'_storage'>
}

export interface SearchData {
  items: PageDoc[]
  rules: PageDoc[]
  recipes: SearchRecipeHit[]
  tasks: TaskDoc[]
}

export interface TableDocs {
  userProfiles: ProfileDoc
  families: FamilyDetailDoc
  familyMembers: FamilyMemberDoc
  apiKeys: ApiKeyDoc
  pages: PageDoc
  routines: RoutineDoc
  tasks: TaskDoc
  recipes: RecipeDoc
  recipeIngredients: RecipeIngredientDoc
  recipeSteps: RecipeStepDoc
  recipeImportJobs: RecipeImportJobDoc
  groceryItems: GroceryItemDoc
  routineCompletions: RoutineCompletionDoc
  users: UserDoc
  _storage: StorageDoc
}

export type TableName = keyof TableDocs
export type Doc<TTable extends TableName> = TableDocs[TTable]

// ─── DTO mapping ──────────────────────────────────────────────────────

function id<TTable extends string>(value: string): Id<TTable> {
  return value as Id<TTable>
}

function mapProfile(dto: Profile): ProfileDoc {
  return {
    _id: id<'userProfiles'>(dto.id),
    userId: id<'users'>(dto.userId),
    displayName: dto.displayName,
    locale: dto.locale,
    timezone: dto.timezone,
    currentFamilyId: dto.currentFamilyId ? id<'families'>(dto.currentFamilyId) : undefined,
    aiConsent: dto.aiConsent,
    ageConfirmed: dto.ageConfirmed,
    username: dto.username ?? undefined,
  }
}

function mapFamilySummary(dto: FamilySummary): FamilySummaryDoc {
  return {
    _id: id<'families'>(dto.id),
    name: dto.name,
    ownerUserId: id<'users'>(dto.ownerUserId),
    createdAt: dto.createdAt,
    role: dto.role,
    displayName: dto.displayName,
    current: dto.current,
  }
}

function mapFamilyDetail(dto: FamilyDetail): FamilyDetailDoc {
  return {
    ...mapFamilySummary(dto),
    inviteToken: dto.inviteToken ?? undefined,
    ownerLocale: dto.ownerLocale,
  }
}

function mapMember(dto: FamilyMember): FamilyMemberDoc {
  return {
    _id: id<'familyMembers'>(dto.id),
    familyId: id<'families'>(dto.familyId),
    userId: id<'users'>(dto.userId),
    role: dto.role,
    displayName: dto.displayName,
    joinedAt: dto.joinedAt,
    invitedBy: dto.invitedBy ? id<'users'>(dto.invitedBy) : undefined,
    username: dto.username ?? undefined,
    isOwner: dto.isOwner,
    you: dto.you,
  }
}

function mapApiKey(dto: ApiKeyDto): ApiKeyDoc {
  return {
    _id: id<'apiKeys'>(dto.id),
    label: dto.label ?? undefined,
    createdAt: dto.createdAt,
  }
}

function mapPage(dto: Page): PageDoc {
  return {
    _id: id<'pages'>(dto.id),
    _creationTime: dto.updatedAt,
    familyId: id<'families'>(dto.familyId),
    title: dto.title,
    titleLocale: dto.titleLocale ?? undefined,
    slug: dto.slug,
    type: dto.type,
    content: dto.content,
    contentLocale: dto.contentLocale ?? undefined,
    location: dto.location ?? undefined,
    locationLocale: dto.locationLocale ?? undefined,
    photoId: dto.photoId ? id<'_storage'>(dto.photoId) : undefined,
    thumbnailPhotoId: dto.thumbnailPhotoId ? id<'_storage'>(dto.thumbnailPhotoId) : undefined,
    pinnedToToday: dto.pinnedToToday ?? undefined,
    createdBy: dto.createdBy ? id<'users'>(dto.createdBy) : null,
    updatedBy: dto.updatedBy ? id<'users'>(dto.updatedBy) : null,
    updatedAt: dto.updatedAt,
  }
}

function pagePhotoUrl(dto: Page): string | null {
  if (dto.type !== 'item') return null
  const fileId = dto.thumbnailPhotoId ?? dto.photoId
  return fileId ? fileUrl(fileId) : null
}

function mapCatalogItem(dto: Page): PageCatalogItem {
  return {
    _id: id<'pages'>(dto.id),
    _creationTime: dto.updatedAt,
    title: dto.title,
    slug: dto.slug,
    type: dto.type,
    photoUrl: pagePhotoUrl(dto),
  }
}

function mapRoutine(dto: Routine): RoutineDoc {
  return {
    _id: id<'routines'>(dto.id),
    familyId: id<'families'>(dto.familyId),
    title: dto.title,
    titleLocale: dto.titleLocale ?? undefined,
    description: dto.description ?? undefined,
    descriptionLocale: dto.descriptionLocale ?? undefined,
    frequency: dto.frequency,
    dayOfWeek: dto.dayOfWeek ?? undefined,
    dayOfMonth: dto.dayOfMonth ?? undefined,
    pageId: dto.pageId ? id<'pages'>(dto.pageId) : undefined,
    sortOrder: dto.sortOrder,
    isActive: dto.isActive,
    createdBy: dto.createdBy ? id<'users'>(dto.createdBy) : null,
  }
}

function mapSyncRoutine(dto: SyncRoutine): SyncRoutineDoc {
  return {
    ...mapRoutine(dto),
    isDone: dto.isDone,
    completedBy: dto.completedBy ? id<'users'>(dto.completedBy) : null,
  }
}

function mapCompletion(dto: RoutineCompletion): RoutineCompletionDoc {
  return {
    _id: id<'routineCompletions'>(dto.id),
    familyId: id<'families'>(dto.familyId),
    routineId: id<'routines'>(dto.routineId),
    date: dto.date,
    completedBy: dto.completedBy ? id<'users'>(dto.completedBy) : null,
  }
}

function mapTask(dto: Task): TaskDoc {
  return {
    _id: id<'tasks'>(dto.id),
    familyId: id<'families'>(dto.familyId),
    title: dto.title,
    titleLocale: dto.titleLocale ?? undefined,
    note: dto.note ?? undefined,
    noteLocale: dto.noteLocale ?? undefined,
    status: dto.status,
    dueDate: dto.dueDate ?? undefined,
    createdBy: dto.createdBy ? id<'users'>(dto.createdBy) : null,
    completedAt: dto.completedAt ?? undefined,
    createdAt: dto.createdAt,
  }
}

function mapGroceryItem(dto: GroceryItem): GroceryItemDoc {
  return {
    _id: id<'groceryItems'>(dto.id),
    familyId: id<'families'>(dto.familyId),
    name: dto.name,
    nameLocale: dto.nameLocale ?? undefined,
    count: dto.count ?? undefined,
    quantity: dto.quantity ?? undefined,
    status: dto.status,
    addedBy: dto.addedBy ? id<'users'>(dto.addedBy) : null,
    boughtAt: dto.boughtAt ?? undefined,
    boughtBy: dto.boughtBy ? id<'users'>(dto.boughtBy) : undefined,
    createdAt: dto.createdAt,
  }
}

function mapRecipe(dto: Recipe): RecipeDoc {
  return {
    _id: id<'recipes'>(dto.id),
    familyId: id<'families'>(dto.familyId),
    title: dto.title,
    titleLocale: dto.titleLocale ?? undefined,
    status: dto.status,
    sourceUrl: dto.sourceUrl,
    normalizedSourceUrl: dto.normalizedSourceUrl,
    sourceType: dto.sourceType,
    sourceDomain: dto.sourceDomain,
    sourceName: dto.sourceName ?? undefined,
    sourceImageUrl: dto.sourceImageStorageId
      ? fileUrl(dto.sourceImageStorageId)
      : dto.sourceImageUrl ?? undefined,
    sourceImageStorageId: dto.sourceImageStorageId
      ? id<'_storage'>(dto.sourceImageStorageId)
      : undefined,
    sourceLanguage: dto.sourceLanguage ?? undefined,
    notes: dto.notes ?? undefined,
    notesLocale: dto.notesLocale ?? undefined,
    ingredientCount: dto.ingredientCount,
    stepCount: dto.stepCount,
    createdBy: dto.createdBy ? id<'users'>(dto.createdBy) : null,
    updatedBy: dto.updatedBy ? id<'users'>(dto.updatedBy) : null,
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
    reviewedAt: dto.reviewedAt ?? undefined,
    manuallyEditedAt: dto.manuallyEditedAt ?? undefined,
  }
}

function mapIngredient(dto: RecipeIngredient): RecipeIngredientDoc {
  return {
    _id: id<'recipeIngredients'>(dto.id),
    familyId: id<'families'>(dto.familyId),
    recipeId: id<'recipes'>(dto.recipeId),
    section: dto.section ?? undefined,
    text: dto.text,
    sourceLocale: dto.sourceLocale ?? undefined,
    sortOrder: dto.sortOrder,
  }
}

function mapStep(dto: RecipeStep): RecipeStepDoc {
  return {
    _id: id<'recipeSteps'>(dto.id),
    familyId: id<'families'>(dto.familyId),
    recipeId: id<'recipes'>(dto.recipeId),
    section: dto.section ?? undefined,
    text: dto.text,
    sourceLocale: dto.sourceLocale ?? undefined,
    sortOrder: dto.sortOrder,
  }
}

function mapSection(dto: RecipeSection): RecipeSectionDoc {
  return {
    name: dto.name,
    ingredients: dto.ingredients.map(mapIngredient),
    steps: dto.steps.map(mapStep),
  }
}

function mapRecipeDetail(dto: RecipeDetail): RecipeDetailDoc {
  return {
    recipe: mapRecipe(dto.recipe),
    ingredients: dto.ingredients.map(mapIngredient),
    steps: dto.steps.map(mapStep),
    sections: dto.sections.map(mapSection),
    canManage: dto.canManage,
  }
}

function mapImportJob(dto: RecipeImportJob): RecipeImportJobDoc {
  return {
    _id: id<'recipeImportJobs'>(dto.id),
    familyId: id<'families'>(dto.familyId),
    recipeId: id<'recipes'>(dto.recipeId),
    sourceUrl: dto.sourceUrl,
    normalizedSourceUrl: dto.normalizedSourceUrl,
    sourceType: dto.sourceType,
    sourceDomain: dto.sourceDomain,
    targetLocale: dto.targetLocale ?? undefined,
    pipelineVersion: dto.pipelineVersion ?? undefined,
    createdBy: dto.createdBy ? id<'users'>(dto.createdBy) : null,
    status: dto.status,
    stage: dto.stage,
    attemptCount: dto.attemptCount,
    lastErrorCode: dto.lastErrorCode ?? undefined,
    lastErrorMessage: dto.lastErrorMessage ?? undefined,
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
  }
}

function mapImportDetail(dto: RecipeImportDetail): RecipeImportDetailDoc {
  return {
    job: mapImportJob(dto.job),
    recipe: mapRecipe(dto.recipe),
    sections: dto.sections.map(mapSection),
  }
}

function mapToday(dto: SyncResponse): TodayData {
  return {
    date: dto.date,
    profile: mapProfile(dto.profile),
    family: {
      _id: id<'families'>(dto.family.id),
      name: dto.family.name,
    },
    role: dto.role,
    routines: dto.routines.map(mapSyncRoutine),
    tasks: dto.tasks.map(mapTask),
    completions: dto.completions.map(mapCompletion),
    pinnedRules: dto.pinnedRules.map(mapPage),
    shopping: dto.shopping.map(mapGroceryItem),
  }
}

function mapUpcomingItem(dto: UpcomingItem): UpcomingItem {
  if (dto.kind === 'routine') {
    return {
      ...dto,
      dayOfWeek: dto.dayOfWeek ?? null,
      dayOfMonth: dto.dayOfMonth ?? null,
      pageId: dto.pageId ?? null,
    }
  }
  return dto
}

function mapSearch(dto: SearchResponse): SearchData {
  return {
    items: dto.items.map(mapPage),
    rules: dto.rules.map(mapPage),
    recipes: dto.recipes.map((recipe) => ({
      _id: id<'recipes'>(recipe.id),
      title: recipe.title,
      status: recipe.status,
      sourceDomain: recipe.sourceDomain,
      sourceName: recipe.sourceName ?? undefined,
      sourceImageStorageId: recipe.sourceImageStorageId
        ? id<'_storage'>(recipe.sourceImageStorageId)
        : undefined,
    })),
    tasks: dto.tasks.map(mapTask),
  }
}

const EMPTY_SEARCH: SearchData = {
  items: [],
  rules: [],
  recipes: [],
  tasks: [],
}

// ─── Query keys ───────────────────────────────────────────────────────

const qk = {
  profile: ['profile'] as const,
  families: ['families'] as const,
  family: (familyId?: string) => ['family', familyId] as const,
  members: (familyId?: string) => ['members', familyId] as const,
  apiKeys: (familyId?: string) => ['api-keys', familyId] as const,
  invite: (token?: string) => ['invite', token] as const,
  sync: (date: string, currentDate: string, includeUndated: boolean) =>
    ['sync', date, currentDate, includeUndated] as const,
  upcoming: (afterDate: string) => ['upcoming', afterDate] as const,
  routines: (includeInactive: boolean) => ['routines', includeInactive] as const,
  routine: (routineId?: string) => ['routine', routineId] as const,
  routineDone: (routineId: string, date: string) =>
    ['routine-done', routineId, date] as const,
  pages: (type: PageType) => ['pages', type] as const,
  allPages: ['pages', 'all'] as const,
  page: (pageId?: string) => ['page', pageId] as const,
  pageBySlug: (slug?: string) => ['page-slug', slug] as const,
  pageTitles: ['page-titles'] as const,
  wikiTargets: ['wiki-targets'] as const,
  recipes: ['recipes'] as const,
  recipe: (recipeId?: string) => ['recipe', recipeId] as const,
  recipeImports: ['recipe-imports'] as const,
  recipeImport: (jobId?: string) => ['recipe-import', jobId] as const,
  shopping: (date: string) => ['shopping', date] as const,
  grocery: (itemId?: string) => ['grocery-item', itemId] as const,
  task: (taskId?: string) => ['task', taskId] as const,
  search: (query: string) => ['search', query] as const,
}

const QUERY_DEFAULTS = { retry: 2, retryDelay: 1000 } as const
const CATALOG_POLL_MS = 15_000
const SYNC_POLL_MS = 5_000
const SHOPPING_POLL_MS = 4_000
const IMPORT_POLL_MS = 1_500

function isNotFound(error: unknown): boolean {
  return error instanceof AppError && error.status === 404
}

function isUnauthorized(error: unknown): boolean {
  return (
    error instanceof AppError &&
    (error.status === 401 ||
      error.code === 'unauthorized' ||
      error.code === 'auth_not_configured')
  )
}

async function getOrNull<T>(path: string, signal?: AbortSignal): Promise<T | null> {
  try {
    return await apiClient.get<T>(path, { signal })
  } catch (error) {
    if (isNotFound(error)) return null
    throw error
  }
}

function updateSyncQueries(
  queryClient: QueryClient,
  updater: (data: TodayData) => TodayData,
  date?: string,
): void {
  for (const [key, value] of queryClient.getQueriesData<TodayData>({ queryKey: ['sync'] })) {
    if (!value) continue
    if (date !== undefined && key[1] !== date) continue
    queryClient.setQueryData(key, updater(value))
  }
}

function snapshot<T>(queryClient: QueryClient, queryKey: QueryKey) {
  return queryClient.getQueriesData<T>({ queryKey })
}

function restore(
  queryClient: QueryClient,
  snapshots: Array<[QueryKey, unknown]>,
): void {
  for (const [key, value] of snapshots) queryClient.setQueryData(key, value)
}

// ─── Session / profile / family ───────────────────────────────────────

export function useCurrentProfile(): ProfileDoc | null | undefined {
  const { isAuthenticated, isLoading } = useSession()
  const { data } = useQuery({
    queryKey: qk.profile,
    queryFn: async ({ signal }): Promise<ProfileDoc | null> => {
      try {
        const dto = await apiClient.get<Profile | null>('/api/v1/profile', { signal })
        return dto ? mapProfile(dto) : null
      } catch (error) {
        // A signed-out visitor is a normal state for the auth shell, not an
        // error the UI should retry.
        if (isUnauthorized(error)) return null
        throw error
      }
    },
    enabled: !isLoading && isAuthenticated,
    staleTime: Infinity,
    refetchOnMount: 'always',
    retry: false,
  })
  return data
}

/** The user's families (owned + joined), with their per-family role. */
export function useMyFamilies() {
  const { isAuthenticated, isLoading } = useSession()
  const { data } = useQuery({
    queryKey: qk.families,
    queryFn: async ({ signal }) =>
      (await apiClient.get<FamilySummary[]>('/api/v1/families', { signal })).map(
        mapFamilySummary,
      ),
    enabled: !isLoading && isAuthenticated,
    staleTime: Infinity,
    refetchOnMount: 'always',
    ...QUERY_DEFAULTS,
  })
  return data
}

/** The active family, derived from profile.currentFamilyId. */
export function useCurrentFamily() {
  const profile = useCurrentProfile()
  const familyId = profile?.currentFamilyId
  const { data } = useQuery({
    queryKey: qk.family(familyId),
    queryFn: async ({ signal }): Promise<FamilyDetailDoc | null> => {
      if (!familyId) return null
      const dto = await getOrNull<FamilyDetail>(
        `/api/v1/families/${encodeURIComponent(familyId)}`,
        signal,
      )
      return dto ? mapFamilyDetail(dto) : null
    },
    enabled: Boolean(familyId),
    staleTime: Infinity,
    refetchOnMount: 'always',
    ...QUERY_DEFAULTS,
  })
  return data
}

export function useCurrentFamilyId(): Id<'families'> | undefined {
  return useCurrentProfile()?.currentFamilyId ?? undefined
}

export function useCurrentRole(): FamilyRole | undefined {
  return useCurrentFamily()?.role
}

// ─── Family management ────────────────────────────────────────────────

export function useCreateFamily() {
  const queryClient = useQueryClient()
  return async (name: string) => {
    const family = mapFamilyDetail(
      await apiClient.post<FamilyDetail>('/api/v1/families', { name }),
    )
    // Creating a family also makes it current, so every family-scoped cache
    // must refetch.
    await queryClient.invalidateQueries()
    return family
  }
}

export function useAcceptInvite() {
  const queryClient = useQueryClient()
  return async (token: string, displayName?: string) => {
    const result = await apiClient.post<{
      familyId: string
      alreadyMember: boolean
      role: FamilyRole
    }>(`/api/v1/invites/${encodeURIComponent(token)}/accept`, { displayName })
    await queryClient.invalidateQueries()
    return result
  }
}

export function useSetCurrentFamily() {
  const queryClient = useQueryClient()
  return async (familyId: Id<'families'>) => {
    const family = mapFamilyDetail(
      await apiClient.post<FamilyDetail>(
        `/api/v1/families/${encodeURIComponent(familyId)}/current`,
      ),
    )
    await queryClient.invalidateQueries()
    return family
  }
}

export function useListMembers(familyId: Id<'families'> | undefined) {
  const { data } = useQuery({
    queryKey: qk.members(familyId),
    queryFn: async ({ signal }) =>
      (
        await apiClient.get<FamilyMember[]>(
          `/api/v1/families/${encodeURIComponent(familyId!)}/members`,
          { signal },
        )
      ).map(mapMember),
    enabled: Boolean(familyId),
    staleTime: Infinity,
    refetchOnMount: 'always',
    ...QUERY_DEFAULTS,
  })
  return data
}

export function useSetMemberRole() {
  const queryClient = useQueryClient()
  return async (
    familyId: Id<'families'>,
    userId: Id<'users'>,
    role: 'admin' | 'user',
  ) => {
    const member = mapMember(
      await apiClient.patch<FamilyMember>(
        `/api/v1/families/${encodeURIComponent(familyId)}/members/${encodeURIComponent(userId)}`,
        { role },
      ),
    )
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['members'] }),
      queryClient.invalidateQueries({ queryKey: ['family'] }),
      queryClient.invalidateQueries({ queryKey: qk.families }),
    ])
    return member
  }
}

export function useRemoveMember() {
  const queryClient = useQueryClient()
  return async (familyId: Id<'families'>, userId: Id<'users'>) => {
    await apiClient.delete(
      `/api/v1/families/${encodeURIComponent(familyId)}/members/${encodeURIComponent(userId)}`,
    )
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['members'] }),
      queryClient.invalidateQueries({ queryKey: ['family'] }),
    ])
  }
}

export function useLeaveFamily() {
  const queryClient = useQueryClient()
  return async (familyId: Id<'families'>) => {
    await apiClient.post(
      `/api/v1/families/${encodeURIComponent(familyId)}/leave`,
    )
    await queryClient.invalidateQueries()
  }
}

export function useRegenerateInviteToken() {
  const queryClient = useQueryClient()
  return async (familyId: Id<'families'>) => {
    const result = await apiClient.post<{ inviteToken: string }>(
      `/api/v1/families/${encodeURIComponent(familyId)}/invite-token`,
    )
    await queryClient.invalidateQueries({ queryKey: ['family'] })
    return result
  }
}

/**
 * Username/password member management has no route in the current API. Keep
 * the hook surface so screens compile; the call rejects with `AppError` until
 * the endpoint exists.
 */
export function useCreateUsernameUser() {
  return async (
    _familyId: Id<'families'>,
    _username: string,
    _displayName: string,
    _password: string,
  ): Promise<{ username: string }> => {
    throw new AppError(
      501,
      'not_implemented',
      'Username accounts are not available in this API',
    )
  }
}

export function useChangeUsernamePassword() {
  return async (
    _familyId: Id<'families'>,
    _targetUserId: Id<'users'>,
    _newPassword: string,
    _currentPassword?: string,
  ): Promise<void> => {
    throw new AppError(
      501,
      'not_implemented',
      'Username password changes are not available in this API',
    )
  }
}

export function useRenameFamily() {
  const queryClient = useQueryClient()
  return async (familyId: Id<'families'>, name: string) => {
    const family = mapFamilyDetail(
      await apiClient.patch<FamilyDetail>(
        `/api/v1/families/${encodeURIComponent(familyId)}`,
        { name },
      ),
    )
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['family'] }),
      queryClient.invalidateQueries({ queryKey: qk.families }),
    ])
    return family
  }
}

export function useDeleteFamily() {
  const queryClient = useQueryClient()
  return async (familyId: Id<'families'>) => {
    await apiClient.delete(`/api/v1/families/${encodeURIComponent(familyId)}`)
    await queryClient.invalidateQueries()
  }
}

export function useInviteFamily(token: string | undefined) {
  const { data } = useQuery({
    queryKey: qk.invite(token),
    queryFn: async ({ signal }): Promise<InviteFamilyDoc | null> => {
      if (!token) return null
      const dto = await getOrNull<{
        familyId: string
        name: string
        isMember: boolean
      }>(`/api/v1/invites/${encodeURIComponent(token)}`, signal)
      if (!dto) return null
      return {
        _id: id<'families'>(dto.familyId),
        familyId: id<'families'>(dto.familyId),
        name: dto.name,
        isMember: dto.isMember,
      }
    },
    enabled: Boolean(token),
    ...QUERY_DEFAULTS,
  })
  return data
}

// ─── API keys (per-family, owner-managed) ──────────────────────────────

export function useApiKeys(familyId: Id<'families'> | undefined) {
  const { data } = useQuery({
    queryKey: qk.apiKeys(familyId),
    queryFn: async ({ signal }) =>
      (
        await apiClient.get<ApiKeyDto[]>(
          `/api/v1/families/${encodeURIComponent(familyId!)}/api-keys`,
          { signal },
        )
      ).map(mapApiKey),
    enabled: Boolean(familyId),
    staleTime: Infinity,
    refetchOnMount: 'always',
    ...QUERY_DEFAULTS,
  })
  return data
}

export function useCreateApiKey() {
  const queryClient = useQueryClient()
  return async (familyId: Id<'families'>, label?: string) => {
    const result = await apiClient.post<{
      key: string
      apiKey: ApiKeyDto
    }>(`/api/v1/families/${encodeURIComponent(familyId)}/api-keys`, { label })
    await queryClient.invalidateQueries({ queryKey: ['api-keys'] })
    return result
  }
}

export function useRevokeApiKey() {
  const queryClient = useQueryClient()
  return async (keyId: Id<'apiKeys'>) => {
    const result = await apiClient.delete<{ id: string; revokedAt: number }>(
      `/api/v1/api-keys/${encodeURIComponent(keyId)}`,
    )
    await queryClient.invalidateQueries({ queryKey: ['api-keys'] })
    return result
  }
}

// ─── Today (family-scoped) ─────────────────────────────────────────────

export function useToday(date: string = todayInSG(), includeUndatedTasks = false) {
  const familyId = useCurrentFamilyId()
  const currentDate = useCurrentSGDate()
  const isToday = date === todayInSG()
  const { data } = useQuery({
    queryKey: qk.sync(date, currentDate, includeUndatedTasks),
    queryFn: async ({ signal }) =>
      mapToday(
        await apiClient.get<SyncResponse>('/api/v1/sync', {
          signal,
          query: { date, currentDate, includeUndated: includeUndatedTasks },
        }),
      ),
    enabled: Boolean(familyId),
    refetchInterval: isToday ? SYNC_POLL_MS : false,
    refetchIntervalInBackground: false,
    ...QUERY_DEFAULTS,
  })
  return data
}

// ─── Routines ──────────────────────────────────────────────────────────

export function useRoutines() {
  const familyId = useCurrentFamilyId()
  const role = useCurrentRole()
  const includeInactive = role === 'admin' || role === 'owner'
  const { data } = useQuery({
    queryKey: qk.routines(includeInactive),
    queryFn: async ({ signal }) =>
      (
        await apiClient.get<Routine[]>('/api/v1/routines', {
          signal,
          query: includeInactive ? { active: false } : undefined,
        })
      ).map(mapRoutine),
    enabled: Boolean(familyId) && role !== undefined,
    refetchInterval: CATALOG_POLL_MS,
    refetchIntervalInBackground: false,
    ...QUERY_DEFAULTS,
  })
  return data
}

export function useRoutine(routineId: string | undefined) {
  const { data: routine } = useQuery({
    queryKey: qk.routine(routineId),
    queryFn: async ({ signal }): Promise<RoutineDoc | null> => {
      if (!routineId) return null
      const dto = await getOrNull<Routine>(
        `/api/v1/routines/${encodeURIComponent(routineId)}`,
        signal,
      )
      return dto ? mapRoutine(dto) : null
    },
    enabled: Boolean(routineId),
    ...QUERY_DEFAULTS,
  })
  const routines = useRoutines()

  // The schedule is kept live by the app shell. Reuse it immediately when
  // opening an editor, while the narrower point query confirms fresh data.
  if (routine === undefined && routineId && routines !== undefined) {
    return routines.find((candidate) => candidate._id === routineId)
  }
  return routine
}

export function useUpcomingTasks(afterDate: string) {
  const familyId = useCurrentFamilyId()
  const { data } = useQuery({
    queryKey: qk.upcoming(afterDate),
    queryFn: async ({ signal }) =>
      (
        await apiClient.get<UpcomingItem[]>('/api/v1/today/upcoming', {
          signal,
          query: { afterDate },
        })
      ).map(mapUpcomingItem),
    enabled: Boolean(familyId),
    refetchInterval: CATALOG_POLL_MS,
    refetchIntervalInBackground: false,
    ...QUERY_DEFAULTS,
  })
  return data
}

// ─── Pages ──────────────────────────────────────────────────────────────

export function usePages(type: PageType): PageCatalogItem[] | undefined {
  const familyId = useCurrentFamilyId()
  const { data } = useQuery({
    queryKey: qk.pages(type),
    queryFn: async ({ signal }) =>
      (
        await apiClient.get<Page[]>('/api/v1/pages', {
          signal,
          query: { type },
        })
      ).map(mapCatalogItem),
    enabled: Boolean(familyId),
    refetchInterval: CATALOG_POLL_MS,
    refetchIntervalInBackground: false,
    ...QUERY_DEFAULTS,
  })
  return data
}

export function usePageBySlug(slug: string | undefined) {
  const familyId = useCurrentFamilyId()
  const { data: page } = useQuery({
    queryKey: qk.pageBySlug(slug),
    queryFn: async ({ signal }): Promise<PageDoc | null> => {
      if (!slug) return null
      const dto = await getOrNull<Page>(
        `/api/v1/pages/by-slug/${encodeURIComponent(slug)}`,
        signal,
      )
      return dto ? mapPage(dto) : null
    },
    enabled: Boolean(familyId && slug),
    ...QUERY_DEFAULTS,
  })
  const pages = useAllPages()

  // Catalog data is already live in the app shell. It provides a useful
  // immediate view on navigation while the page-specific query catches up,
  // without weakening the server-side access check above.
  if (page === undefined && slug && pages !== undefined) {
    return pages.find((candidate) => candidate.slug === slug)
  }
  return page
}

export function usePageById(pageId: Id<'pages'> | undefined) {
  const { data } = useQuery({
    queryKey: qk.page(pageId),
    queryFn: async ({ signal }): Promise<PageDoc | null> => {
      if (!pageId) return null
      const dto = await getOrNull<Page>(
        `/api/v1/pages/${encodeURIComponent(pageId)}`,
        signal,
      )
      return dto ? mapPage(dto) : null
    },
    enabled: Boolean(pageId),
    ...QUERY_DEFAULTS,
  })
  return data
}

export function usePageByRecordId(pageId: string | undefined) {
  return usePageById(pageId)
}

export function useWikiTargetMap() {
  const familyId = useCurrentFamilyId()
  const { data: targets } = useQuery({
    queryKey: qk.wikiTargets,
    queryFn: async ({ signal }) =>
      apiClient.get<
        Array<{
          key: string
          id: string
          title: string
          slug: string | null
          type: PageType | 'recipe'
        }>
      >('/api/v1/wiki/targets', { signal }),
    enabled: Boolean(familyId),
    refetchInterval: CATALOG_POLL_MS,
    refetchIntervalInBackground: false,
    ...QUERY_DEFAULTS,
  })
  // The API wiki-target map currently covers pages only. Merge published
  // recipes client-side to preserve the old server map's recipe targets.
  const recipes = useRecipes()
  return useMemo(() => {
    if (targets === undefined) return undefined
    const map: Record<string, WikiTargetDoc> = {}
    for (const target of targets) {
      map[target.key] = {
        id: target.id,
        type: target.type,
        slug: target.slug ?? undefined,
        title: target.title,
      }
    }
    for (const recipe of recipes ?? []) {
      const recipeTarget: WikiTargetDoc = {
        id: recipe._id,
        type: 'recipe',
        title: recipe.title,
      }
      const titleKey = recipe.title.toLowerCase()
      if (!map[titleKey]) map[titleKey] = recipeTarget
      map[`recipe:${recipe._id}`] = recipeTarget
    }
    return map
  }, [targets, recipes])
}

export function useAllTitles() {
  const familyId = useCurrentFamilyId()
  const { data: pages } = useQuery({
    queryKey: qk.pageTitles,
    queryFn: async ({ signal }) =>
      apiClient.get<Array<{ id: string; title: string; slug: string; type: PageType }>>(
        '/api/v1/pages/titles',
        { signal },
      ),
    enabled: Boolean(familyId),
    refetchInterval: CATALOG_POLL_MS,
    refetchIntervalInBackground: false,
    ...QUERY_DEFAULTS,
  })
  const recipes = useRecipes()
  return useMemo(() => {
    if (pages === undefined) return undefined
    const titles: PageTitleDoc[] = pages.map((page) => ({
      id: page.id,
      title: page.title,
      slug: page.slug,
      type: page.type,
    }))
    for (const recipe of recipes ?? []) {
      titles.push({ id: recipe._id, title: recipe.title, type: 'recipe' })
    }
    return titles
  }, [pages, recipes])
}

export function useAllPages(enabled = true) {
  const familyId = useCurrentFamilyId()
  const { data } = useQuery({
    queryKey: qk.allPages,
    queryFn: async ({ signal }) =>
      (await apiClient.get<Page[]>('/api/v1/pages', { signal })).map(mapPage),
    enabled: Boolean(familyId) && enabled,
    refetchInterval: CATALOG_POLL_MS,
    refetchIntervalInBackground: false,
    ...QUERY_DEFAULTS,
  })
  return data
}

// ─── Recipes ───────────────────────────────────────────────────────────

export function useRecipes(enabled = true) {
  const familyId = useCurrentFamilyId()
  const { data } = useQuery({
    queryKey: qk.recipes,
    queryFn: async ({ signal }) =>
      (await apiClient.get<Recipe[]>('/api/v1/recipes', { signal })).map(mapRecipe),
    enabled: Boolean(familyId) && enabled,
    refetchInterval: CATALOG_POLL_MS,
    refetchIntervalInBackground: false,
    ...QUERY_DEFAULTS,
  })
  return data
}

export function useRecipe(recipeId: string | undefined) {
  const { data } = useQuery({
    queryKey: qk.recipe(recipeId),
    queryFn: async ({ signal }): Promise<RecipeDetailDoc | null> => {
      if (!recipeId) return null
      const dto = await getOrNull<RecipeDetail>(
        `/api/v1/recipes/${encodeURIComponent(recipeId)}`,
        signal,
      )
      return dto ? mapRecipeDetail(dto) : null
    },
    enabled: Boolean(recipeId),
    ...QUERY_DEFAULTS,
  })
  return data
}

function activeImportJob(job: RecipeImportJobDoc): boolean {
  return job.status === 'queued' || job.status === 'processing'
}

export function useRecipeImports() {
  const familyId = useCurrentFamilyId()
  const { data } = useQuery({
    queryKey: qk.recipeImports,
    queryFn: async ({ signal }) =>
      (
        await apiClient.get<RecipeImportJob[]>('/api/v1/recipe-imports', { signal })
      ).map(mapImportJob),
    enabled: Boolean(familyId),
    refetchInterval: (query) =>
      query.state.data?.some(activeImportJob) ? IMPORT_POLL_MS : false,
    refetchIntervalInBackground: false,
    ...QUERY_DEFAULTS,
  })
  return data
}

export function useRecipeImport(jobId: string | undefined) {
  const { data } = useQuery({
    queryKey: qk.recipeImport(jobId),
    queryFn: async ({ signal }): Promise<RecipeImportDetailDoc | null> => {
      if (!jobId) return null
      const dto = await getOrNull<RecipeImportDetail>(
        `/api/v1/recipe-imports/${encodeURIComponent(jobId)}`,
        signal,
      )
      return dto ? mapImportDetail(dto) : null
    },
    enabled: Boolean(jobId),
    refetchInterval: (query) => {
      const job = query.state.data?.job
      return job && activeImportJob(job) ? IMPORT_POLL_MS : false
    },
    refetchIntervalInBackground: false,
    ...QUERY_DEFAULTS,
  })
  return data
}

export function useCreateRecipeImport() {
  const familyId = useCurrentFamilyId()
  const queryClient = useQueryClient()
  return async (url: string) => {
    if (!familyId) throw new AppError(400, 'bad_request', 'No active family')
    const result = await apiClient.post<{
      kind: 'import' | 'recipe'
      recipeId: string
      jobId: string | null
    }>('/api/v1/recipe-imports', { url })
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: qk.recipeImports }),
      queryClient.invalidateQueries({ queryKey: qk.recipes }),
    ])
    return result
  }
}

export function useRetryRecipeImport() {
  const queryClient = useQueryClient()
  return async (jobId: Id<'recipeImportJobs'>) => {
    const job = mapImportJob(
      await apiClient.post<RecipeImportJob>(
        `/api/v1/recipe-imports/${encodeURIComponent(jobId)}/retry`,
      ),
    )
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: qk.recipeImports }),
      queryClient.invalidateQueries({ queryKey: qk.recipeImport(jobId) }),
    ])
    return job
  }
}

export function useDiscardRecipeImport() {
  const queryClient = useQueryClient()
  return async (jobId: Id<'recipeImportJobs'>) => {
    await apiClient.delete(
      `/api/v1/recipe-imports/${encodeURIComponent(jobId)}`,
    )
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: qk.recipeImports }),
      queryClient.invalidateQueries({ queryKey: qk.recipeImport(jobId) }),
      queryClient.invalidateQueries({ queryKey: qk.recipes }),
    ])
  }
}

export function usePublishRecipe() {
  const queryClient = useQueryClient()
  return async (input: {
    jobId: Id<'recipeImportJobs'>
    title: string
    sections: { name: string; ingredients: string[]; steps: string[] }[]
    notes: string
  }) => {
    const detail = mapRecipeDetail(
      await apiClient.post<RecipeDetail>(
        `/api/v1/recipe-imports/${encodeURIComponent(input.jobId)}/publish`,
        {
          title: input.title,
          sections: input.sections,
          notes: input.notes,
        },
      ),
    )
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: qk.recipeImports }),
      queryClient.invalidateQueries({ queryKey: qk.recipes }),
      queryClient.invalidateQueries({ queryKey: qk.recipe(detail.recipe._id) }),
      queryClient.invalidateQueries({ queryKey: ['search'] }),
    ])
    return detail.recipe._id
  }
}

export function useUpdateRecipe() {
  const queryClient = useQueryClient()
  return async (input: {
    recipeId: Id<'recipes'>
    title: string
    sections: { name: string; ingredients: string[]; steps: string[] }[]
    notes: string
  }) => {
    const detail = mapRecipeDetail(
      await apiClient.patch<RecipeDetail>(
        `/api/v1/recipes/${encodeURIComponent(input.recipeId)}`,
        {
          title: input.title,
          sections: input.sections,
          notes: input.notes,
        },
      ),
    )
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: qk.recipes }),
      queryClient.invalidateQueries({ queryKey: qk.recipe(input.recipeId) }),
      queryClient.invalidateQueries({ queryKey: ['search'] }),
    ])
    return detail
  }
}

export function useDeleteRecipe() {
  const queryClient = useQueryClient()
  return async (recipeId: Id<'recipes'>) => {
    await apiClient.delete(`/api/v1/recipes/${encodeURIComponent(recipeId)}`)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: qk.recipes }),
      queryClient.invalidateQueries({ queryKey: qk.recipe(recipeId) }),
      queryClient.invalidateQueries({ queryKey: ['search'] }),
    ])
  }
}

// ─── Shopping ──────────────────────────────────────────────────────────

export function useShopping() {
  const familyId = useCurrentFamilyId()
  const currentDate = useCurrentSGDate()
  const { data } = useQuery({
    queryKey: qk.shopping(currentDate),
    queryFn: async ({ signal }) =>
      (
        await apiClient.get<GroceryItem[]>('/api/v1/grocery-items', {
          signal,
          query: { currentDate },
        })
      ).map(mapGroceryItem),
    enabled: Boolean(familyId),
    refetchInterval: SHOPPING_POLL_MS,
    refetchIntervalInBackground: false,
    ...QUERY_DEFAULTS,
  })
  return data
}

export function useGroceryItem(itemId: string | undefined) {
  const { data } = useQuery({
    queryKey: qk.grocery(itemId),
    queryFn: async ({ signal }): Promise<GroceryItemDoc | null> => {
      if (!itemId) return null
      const dto = await getOrNull<GroceryItem>(
        `/api/v1/grocery-items/${encodeURIComponent(itemId)}`,
        signal,
      )
      return dto ? mapGroceryItem(dto) : null
    },
    enabled: Boolean(itemId),
    ...QUERY_DEFAULTS,
  })
  return data
}

/**
 * Keep the small set of primary family views subscribed while the app shell is
 * mounted, so a tab switch does not briefly flash a loading state. Query calls
 * are deduplicated by TanStack Query.
 */
export function useNavigationWarmup() {
  const today = todayInSG()

  useToday(today, true)
  useRoutines()
  usePages('item')
  useRecipes()
  useShopping()
}

// ─── File storage ───────────────────────────────────────────────────────

/** Authenticated file URL; `undefined` when no file is attached. */
export function useStorageUrl(storageId: Id<'_storage'> | undefined) {
  return storageId ? fileUrl(storageId) : undefined
}

/** Uploads image bytes and resolves with the server-owned file ID. */
export function useGenerateUploadUrl() {
  return async (blob: Blob, contentType = 'image/jpeg'): Promise<Id<'_storage'>> => {
    const file = await uploadFileBytes(blob, contentType)
    return id<'_storage'>(file.fileId)
  }
}

// ─── Mutations ──────────────────────────────────────────────────────────

export function useToggleRoutineCompletion() {
  const queryClient = useQueryClient()
  return async (routineId: Id<'routines'>, date: string) => {
    const syncSnapshots = snapshot<TodayData>(queryClient, ['sync'])
    const doneKey = qk.routineDone(routineId, date)
    const doneSnapshot = queryClient.getQueryData<boolean>(doneKey)

    let wasDone: boolean | undefined
    for (const [key, value] of queryClient.getQueriesData<TodayData>({ queryKey: ['sync'] })) {
      if (key[1] !== date || !value) continue
      const routine = value.routines.find((candidate) => candidate._id === routineId)
      if (routine) {
        wasDone = routine.isDone
        break
      }
    }
    const nextDone = wasDone === undefined ? !(doneSnapshot ?? false) : !wasDone

    updateSyncQueries(
      queryClient,
      (data) => ({
        ...data,
        routines: data.routines.map((routine) =>
          routine._id === routineId ? { ...routine, isDone: nextDone } : routine,
        ),
      }),
      date,
    )
    if (doneSnapshot !== undefined) queryClient.setQueryData(doneKey, nextDone)

    try {
      await apiClient.post(
        `/api/v1/routines/${encodeURIComponent(routineId)}/completions/toggle`,
        { date },
      )
    } catch (error) {
      restore(queryClient, syncSnapshots)
      if (doneSnapshot !== undefined) queryClient.setQueryData(doneKey, doneSnapshot)
      throw error
    } finally {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sync'] }),
        queryClient.invalidateQueries({ queryKey: ['routine-done'] }),
      ])
    }
  }
}

export function useRoutineDone(routineId: Id<'routines'> | undefined, date: string) {
  const { data } = useQuery({
    queryKey: qk.routineDone(routineId ?? '', date),
    queryFn: async ({ signal }) => {
      const result = await apiClient.get<{ isDone: boolean }>(
        '/api/v1/routine-completions',
        { signal, query: { routineId, date } },
      )
      return result.isDone
    },
    enabled: Boolean(routineId),
    ...QUERY_DEFAULTS,
  })
  return data
}

export function useAddTask() {
  const familyId = useCurrentFamilyId()
  const queryClient = useQueryClient()
  return async (title: string, dueDate?: string) => {
    if (!familyId) throw new AppError(400, 'bad_request', 'No active family')
    const task = mapTask(
      await apiClient.post<Task>('/api/v1/tasks', { title, dueDate }),
    )
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['sync'] }),
      queryClient.invalidateQueries({ queryKey: ['task'] }),
    ])
    return task
  }
}

export function useTask(taskId: string | undefined) {
  const { data } = useQuery({
    queryKey: qk.task(taskId),
    queryFn: async ({ signal }): Promise<TaskDoc | null> => {
      if (!taskId) return null
      const dto = await getOrNull<Task>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}`,
        signal,
      )
      return dto ? mapTask(dto) : null
    },
    enabled: Boolean(taskId),
    ...QUERY_DEFAULTS,
  })
  return data
}

export function useToggleTaskDone() {
  const queryClient = useQueryClient()
  return async (taskId: Id<'tasks'>) => {
    const syncSnapshots = snapshot<TodayData>(queryClient, ['sync'])
    const taskKey = qk.task(taskId)
    const taskSnapshot = queryClient.getQueryData<TaskDoc>(taskKey)

    const toggleTask = (task: TaskDoc): TaskDoc => {
      const status = task.status === 'done' ? 'pending' : 'done'
      return {
        ...task,
        status,
        completedAt: status === 'done' ? Date.now() : undefined,
      }
    }

    updateSyncQueries(queryClient, (data) => ({
      ...data,
      tasks: data.tasks.map((task) => (task._id === taskId ? toggleTask(task) : task)),
    }))
    if (taskSnapshot) queryClient.setQueryData(taskKey, toggleTask(taskSnapshot))

    try {
      await apiClient.post(`/api/v1/tasks/${encodeURIComponent(taskId)}/toggle`)
    } catch (error) {
      restore(queryClient, syncSnapshots)
      if (taskSnapshot) queryClient.setQueryData(taskKey, taskSnapshot)
      throw error
    } finally {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sync'] }),
        queryClient.invalidateQueries({ queryKey: taskKey }),
      ])
    }
  }
}

export function useDeleteTask() {
  const queryClient = useQueryClient()
  return async (taskId: Id<'tasks'>) => {
    await apiClient.delete(`/api/v1/tasks/${encodeURIComponent(taskId)}`)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['sync'] }),
      queryClient.invalidateQueries({ queryKey: qk.task(taskId) }),
    ])
  }
}

export function useUpdateTaskDetails() {
  const queryClient = useQueryClient()
  return async (
    taskId: Id<'tasks'>,
    patch: { title?: string; note?: string },
  ) => {
    const syncSnapshots = snapshot<TodayData>(queryClient, ['sync'])
    const taskKey = qk.task(taskId)
    const taskSnapshot = queryClient.getQueryData<TaskDoc>(taskKey)

    updateSyncQueries(queryClient, (data) => ({
      ...data,
      tasks: data.tasks.map((task) =>
        task._id === taskId
          ? {
              ...task,
              ...(patch.title !== undefined ? { title: patch.title } : {}),
              ...(patch.note !== undefined ? { note: patch.note } : {}),
            }
          : task,
      ),
    }))
    if (taskSnapshot) {
      queryClient.setQueryData(taskKey, {
        ...taskSnapshot,
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.note !== undefined ? { note: patch.note } : {}),
      })
    }

    try {
      const task = mapTask(
        await apiClient.patch<Task>(
          `/api/v1/tasks/${encodeURIComponent(taskId)}`,
          patch,
        ),
      )
      queryClient.setQueryData(taskKey, task)
      return task
    } catch (error) {
      restore(queryClient, syncSnapshots)
      if (taskSnapshot) queryClient.setQueryData(taskKey, taskSnapshot)
      throw error
    } finally {
      await queryClient.invalidateQueries({ queryKey: ['sync'] })
    }
  }
}

export function useAddGrocery() {
  const familyId = useCurrentFamilyId()
  const queryClient = useQueryClient()
  return async (name: string) => {
    if (!familyId) throw new AppError(400, 'bad_request', 'No active family')
    const item = mapGroceryItem(
      await apiClient.post<GroceryItem>('/api/v1/grocery-items', {
        name,
        count: 1,
      }),
    )
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['shopping'] }),
      queryClient.invalidateQueries({ queryKey: ['sync'] }),
    ])
    return item
  }
}

export function useAdjustGroceryCount() {
  const queryClient = useQueryClient()
  return async (itemId: Id<'groceryItems'>, delta: -1 | 1) => {
    const item = mapGroceryItem(
      await apiClient.post<GroceryItem>(
        `/api/v1/grocery-items/${encodeURIComponent(itemId)}/count`,
        { delta },
      ),
    )
    queryClient.setQueryData(qk.grocery(itemId), item)
    await queryClient.invalidateQueries({ queryKey: ['shopping'] })
    return item
  }
}

function optimisticallySetGroceryStatus(
  queryClient: QueryClient,
  itemId: Id<'groceryItems'>,
  status: 'pending' | 'bought',
): void {
  const boughtAt = status === 'bought' ? Date.now() : undefined
  for (const [key, value] of queryClient.getQueriesData<GroceryItemDoc[]>({
    queryKey: ['shopping'],
  })) {
    if (!value) continue
    queryClient.setQueryData(
      key,
      value.map((item) =>
        item._id === itemId
          ? {
              ...item,
              status,
              boughtAt,
              boughtBy: status === 'pending' ? undefined : item.boughtBy,
            }
          : item,
      ),
    )
  }

  const itemKey = qk.grocery(itemId)
  const item = queryClient.getQueryData<GroceryItemDoc>(itemKey)
  if (item) {
    queryClient.setQueryData(itemKey, {
      ...item,
      status,
      boughtAt,
      boughtBy: status === 'pending' ? undefined : item.boughtBy,
    })
  }
}

function useGroceryStatusMutation(direction: 'bought' | 'unbought') {
  const queryClient = useQueryClient()
  return async (itemId: Id<'groceryItems'>) => {
    const shoppingSnapshots = snapshot<GroceryItemDoc[]>(queryClient, ['shopping'])
    const itemKey = qk.grocery(itemId)
    const itemSnapshot = queryClient.getQueryData<GroceryItemDoc>(itemKey)

    optimisticallySetGroceryStatus(
      queryClient,
      itemId,
      direction === 'bought' ? 'bought' : 'pending',
    )

    try {
      await apiClient.post(
        `/api/v1/grocery-items/${encodeURIComponent(itemId)}/${direction}`,
      )
    } catch (error) {
      restore(queryClient, shoppingSnapshots)
      if (itemSnapshot) queryClient.setQueryData(itemKey, itemSnapshot)
      throw error
    } finally {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['shopping'] }),
        queryClient.invalidateQueries({ queryKey: itemKey }),
        queryClient.invalidateQueries({ queryKey: ['sync'] }),
      ])
    }
  }
}

export function useMarkGroceryBought() {
  return useGroceryStatusMutation('bought')
}

export function useUnmarkGroceryBought() {
  return useGroceryStatusMutation('unbought')
}

export function useDeleteGroceryItem() {
  const queryClient = useQueryClient()
  return async (itemId: Id<'groceryItems'>) => {
    await apiClient.delete(`/api/v1/grocery-items/${encodeURIComponent(itemId)}`)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['shopping'] }),
      queryClient.invalidateQueries({ queryKey: qk.grocery(itemId) }),
      queryClient.invalidateQueries({ queryKey: ['sync'] }),
    ])
  }
}

export function useSavePage() {
  const familyId = useCurrentFamilyId()
  const queryClient = useQueryClient()
  return async (input: {
    pageId?: Id<'pages'>
    title: string
    type: 'item' | 'rule'
    content: string
    location?: string
    photoId?: Id<'_storage'>
    thumbnailPhotoId?: Id<'_storage'>
    pinnedToToday?: boolean
  }) => {
    if (!familyId) throw new AppError(400, 'bad_request', 'No active family')
    const page = mapPage(
      await apiClient.post<Page>('/api/v1/pages', {
        pageId: input.pageId,
        title: input.title,
        type: input.type,
        content: input.content,
        location: input.location,
        photoId: input.photoId,
        thumbnailPhotoId: input.thumbnailPhotoId,
        pinnedToToday: input.pinnedToToday,
      }),
    )
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['pages'] }),
      queryClient.invalidateQueries({ queryKey: ['page'] }),
      queryClient.invalidateQueries({ queryKey: ['page-slug'] }),
      queryClient.invalidateQueries({ queryKey: qk.pageTitles }),
      queryClient.invalidateQueries({ queryKey: qk.wikiTargets }),
      queryClient.invalidateQueries({ queryKey: ['sync'] }),
      queryClient.invalidateQueries({ queryKey: ['search'] }),
    ])
    return page
  }
}

export function useDeleteRule() {
  const queryClient = useQueryClient()
  return async (pageId: Id<'pages'>) => {
    await apiClient.delete(`/api/v1/pages/${encodeURIComponent(pageId)}`)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['pages'] }),
      queryClient.invalidateQueries({ queryKey: ['page'] }),
      queryClient.invalidateQueries({ queryKey: qk.pageTitles }),
      queryClient.invalidateQueries({ queryKey: qk.wikiTargets }),
      queryClient.invalidateQueries({ queryKey: ['sync'] }),
      queryClient.invalidateQueries({ queryKey: ['search'] }),
    ])
  }
}

export function useSaveRoutine() {
  const familyId = useCurrentFamilyId()
  const queryClient = useQueryClient()
  return async (input: {
    routineId?: Id<'routines'>
    title: string
    description?: string
    frequency: Frequency
    dayOfWeek?: number
    dayOfMonth?: number
    pageId?: Id<'pages'>
    isActive?: boolean
  }) => {
    if (!familyId) throw new AppError(400, 'bad_request', 'No active family')
    const { routineId, ...rest } = input
    const routine = mapRoutine(
      routineId
        ? await apiClient.patch<Routine>(
            `/api/v1/routines/${encodeURIComponent(routineId)}`,
            rest,
          )
        : await apiClient.post<Routine>('/api/v1/routines', rest),
    )
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['routines'] }),
      queryClient.invalidateQueries({ queryKey: qk.routine(routine._id) }),
      queryClient.invalidateQueries({ queryKey: ['sync'] }),
      queryClient.invalidateQueries({ queryKey: ['upcoming'] }),
    ])
    return routine
  }
}

export function useSetRoutineActive() {
  const queryClient = useQueryClient()
  return async (routineId: Id<'routines'>, isActive: boolean) => {
    const routine = mapRoutine(
      await apiClient.patch<Routine>(
        `/api/v1/routines/${encodeURIComponent(routineId)}`,
        { isActive },
      ),
    )
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['routines'] }),
      queryClient.invalidateQueries({ queryKey: qk.routine(routineId) }),
      queryClient.invalidateQueries({ queryKey: ['sync'] }),
      queryClient.invalidateQueries({ queryKey: ['upcoming'] }),
    ])
    return routine
  }
}

export function useDeleteRoutine() {
  const queryClient = useQueryClient()
  return async (routineId: Id<'routines'>) => {
    await apiClient.delete(`/api/v1/routines/${encodeURIComponent(routineId)}`)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['routines'] }),
      queryClient.invalidateQueries({ queryKey: qk.routine(routineId) }),
      queryClient.invalidateQueries({ queryKey: ['sync'] }),
      queryClient.invalidateQueries({ queryKey: ['upcoming'] }),
    ])
  }
}

export function useUpdateRoutineDetails() {
  const queryClient = useQueryClient()
  return async (
    routineId: Id<'routines'>,
    patch: { title?: string; description?: string },
  ) => {
    const routine = mapRoutine(
      await apiClient.patch<Routine>(
        `/api/v1/routines/${encodeURIComponent(routineId)}`,
        patch,
      ),
    )
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['routines'] }),
      queryClient.invalidateQueries({ queryKey: qk.routine(routineId) }),
      queryClient.invalidateQueries({ queryKey: ['sync'] }),
    ])
    return routine
  }
}

export function useEnsureProfile() {
  const queryClient = useQueryClient()
  return async (input: EnsureProfileInput) => {
    const profile = mapProfile(
      await apiClient.post<Profile>('/api/v1/profile/ensure', input),
    )
    await queryClient.invalidateQueries({ queryKey: qk.profile })
    return profile
  }
}

export function useUpdateProfile() {
  const queryClient = useQueryClient()
  return async (input: {
    displayName?: string
    locale?: string
    timezone?: string
  }) => {
    const profile = mapProfile(
      await apiClient.patch<Profile>('/api/v1/profile', input),
    )
    queryClient.setQueryData(qk.profile, profile)
    return profile
  }
}

/** A yes counts only for the permission text it was given on. */
export function useSetAiConsent() {
  const queryClient = useQueryClient()
  return async (aiConsent: boolean) => {
    const profile = mapProfile(
      await apiClient.patch<Profile>('/api/v1/profile', {
        aiConsent,
        ...(aiConsent ? { aiConsentVersion: AI_CONSENT_VERSION } : {}),
      }),
    )
    // An answer from before the change would put the old one back.
    await queryClient.cancelQueries({ queryKey: qk.profile })
    queryClient.setQueryData(qk.profile, profile)
  }
}

// ─── Search (server-side over pages, recipes, and tasks) ───────────────

export function useSearch(query: string, enabled = true) {
  const familyId = useCurrentFamilyId()
  const q = query.trim()
  const { data } = useQuery({
    queryKey: qk.search(q),
    queryFn: async ({ signal }) =>
      mapSearch(
        await apiClient.get<SearchResponse>('/api/v1/search', {
          signal,
          query: { q },
        }),
      ),
    enabled: enabled && Boolean(familyId) && q.length > 0,
    staleTime: 10_000,
    ...QUERY_DEFAULTS,
  })
  return data ?? EMPTY_SEARCH
}

// Retained so modules that only need the hook can share the timer primitive.
export { useEffect, useRef }
