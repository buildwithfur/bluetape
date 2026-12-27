import { useAuth } from '@clerk/expo';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { createApiClient, type ApiClient } from '@bluetape/core/api';
import type {
  DateRange,
  PlannedDish,
  SaveDishesInput,
  SuggestedDish,
  SuggestMealsInput,
} from '@bluetape/core/contracts/meals';
import type { CreateRoutineInput } from '@bluetape/core/contracts/routines';
import type { CreateTaskInput } from '@bluetape/core/contracts/tasks';
import type {
  FamilyDetail,
  FamilyMember,
  FamilySummary,
  GroceryItem,
  Page,
  Recipe,
  RecipeDetail,
  Routine,
  SyncResponse,
  Task,
  UploadedFile,
} from '@bluetape/core/contracts';
import { todayInSingapore } from './dates';

/**
 * Mobile API client.
 *
 * The token getter is registered by `ApiTokenBridge` (see `auth.tsx`) because
 * Clerk's `getToken` is a hook. Keeping the client outside React means query
 * functions and the raw-bytes upload helper can share it.
 */
const configuredBaseUrl = (process.env.EXPO_PUBLIC_API_BASE_URL ?? '').trim().replace(/\/+$/, '');

export const apiBaseUrl = configuredBaseUrl;
export const isApiConfigured = apiBaseUrl.length > 0;

type TokenGetter = () => Promise<string | null>;

let tokenGetter: TokenGetter | null = null;

export function setApiTokenGetter(getter: TokenGetter | null): void {
  tokenGetter = getter;
}

async function getToken(): Promise<string | null> {
  return tokenGetter ? tokenGetter() : null;
}

export const apiClient: ApiClient = createApiClient({
  baseUrl: apiBaseUrl || 'http://127.0.0.1:3000',
  mode: 'bearer',
  getToken: () => getToken(),
});

/** Authenticated file URL; the binary is family-scoped by the API. */
export function fileUrl(fileId: string): string {
  return `${apiBaseUrl}/api/v1/files/${encodeURIComponent(fileId)}`;
}

/** Uploads raw image bytes to `POST /api/v1/files` (never a presigned URL). */
export async function uploadImage(uri: string, contentType = 'image/jpeg'): Promise<UploadedFile> {
  const token = await getToken();
  if (!token) throw new Error('Not authenticated');

  const fileResponse = await fetch(uri);
  const blob = await fileResponse.blob();

  const response = await fetch(`${apiBaseUrl}/api/v1/files`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': contentType },
    body: blob,
  });

  const text = await response.text();
  let payload: unknown;
  try {
    payload = text ? JSON.parse(text) : undefined;
  } catch {
    payload = undefined;
  }

  if (!response.ok) {
    const message =
      (payload as { error?: { message?: unknown } } | undefined)?.error?.message;
    throw new Error(typeof message === 'string' ? message : `Upload failed (${response.status})`);
  }

  return payload as UploadedFile;
}

// ─── Query keys ────────────────────────────────────────────────────────

export const qk = {
  sync: (date: string, currentDate: string) => ['sync', date, currentDate] as const,
  shopping: (currentDate: string) => ['shopping', currentDate] as const,
  notes: () => ['pages', 'item'] as const,
  page: (id: string) => ['page', id] as const,
  rules: () => ['pages', 'rule'] as const,
  recipes: () => ['recipes'] as const,
  recipe: (id: string) => ['recipe', id] as const,
  plannedDishes: (range: DateRange) => ['planned-dishes', range.from, range.to] as const,
  recentlyBought: () => ['recently-bought'] as const,
  members: (familyId: string) => ['members', familyId] as const,
  routines: () => ['routines'] as const,
  families: () => ['families'] as const,
};

// ─── Reads ─────────────────────────────────────────────────────────────

/** Households the signed-in user belongs to. */
export function useFamilies() {
  const { isSignedIn } = useAuth();
  return useQuery({
    enabled: Boolean(isSignedIn),
    queryKey: qk.families(),
    queryFn: ({ signal }) => apiClient.get<FamilySummary[]>('/api/v1/families', { signal }),
    staleTime: 0,
  });
}

export function useCreateFamily() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      apiClient.post<FamilyDetail>('/api/v1/families', { name }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: qk.families() });
      await queryClient.invalidateQueries({ queryKey: ['sync'] });
    },
  });
}

export function useJoinFamily() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (token: string) =>
      apiClient.post<FamilyDetail>(`/api/v1/invites/${encodeURIComponent(token)}/accept`, {}),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: qk.families() });
      await queryClient.invalidateQueries({ queryKey: ['sync'] });
    },
  });
}


export function useSync(date = todayInSingapore()) {
  const currentDate = todayInSingapore();
  return useQuery({
    queryKey: qk.sync(date, currentDate),
    queryFn: ({ signal }) =>
      apiClient.get<SyncResponse>('/api/v1/sync', {
        signal,
        query: { date, currentDate, includeUndated: true },
      }),
    refetchInterval: 5_000,
  });
}

export function useShopping(currentDate = todayInSingapore()) {
  return useQuery({
    queryKey: qk.shopping(currentDate),
    queryFn: ({ signal }) =>
      apiClient.get<GroceryItem[]>('/api/v1/grocery-items', {
        signal,
        query: { currentDate },
      }),
    refetchInterval: 8_000,
  });
}

export function useNotes() {
  return useQuery({
    queryKey: qk.notes(),
    queryFn: ({ signal }) =>
      apiClient.get<Page[]>('/api/v1/pages', { signal, query: { type: 'item' } }),
    refetchInterval: 15_000,
  });
}

export function usePage(pageId: string | undefined) {
  return useQuery({
    queryKey: qk.page(pageId ?? ''),
    queryFn: ({ signal }) =>
      apiClient.get<Page>(`/api/v1/pages/${encodeURIComponent(pageId!)}`, { signal }),
    enabled: Boolean(pageId),
  });
}

export function useRules() {
  return useQuery({
    queryKey: qk.rules(),
    queryFn: ({ signal }) =>
      apiClient.get<Page[]>('/api/v1/pages', { signal, query: { type: 'rule' } }),
  });
}

export function useRecipes() {
  return useQuery({
    queryKey: qk.recipes(),
    queryFn: ({ signal }) => apiClient.get<Recipe[]>('/api/v1/recipes', { signal }),
    refetchInterval: 15_000,
  });
}

export function useRecipe(recipeId: string | undefined) {
  return useQuery({
    queryKey: qk.recipe(recipeId ?? ''),
    queryFn: ({ signal }) =>
      apiClient.get<RecipeDetail>(`/api/v1/recipes/${encodeURIComponent(recipeId!)}`, { signal }),
    enabled: Boolean(recipeId),
  });
}

export function useMembers(familyId: string | undefined) {
  return useQuery({
    queryKey: qk.members(familyId ?? ''),
    queryFn: ({ signal }) =>
      apiClient.get<FamilyMember[]>(
        `/api/v1/families/${encodeURIComponent(familyId!)}/members`,
        { signal },
      ),
    enabled: Boolean(familyId),
  });
}

// ─── Optimistic sync helpers ───────────────────────────────────────────

type SyncSnapshot = Array<[readonly unknown[], SyncResponse | undefined]>;

function syncSnapshots(queryClient: QueryClient): SyncSnapshot {
  return queryClient.getQueriesData<SyncResponse>({ queryKey: ['sync'] });
}

function restoreSync(queryClient: QueryClient, snapshots: SyncSnapshot): void {
  for (const [key, data] of snapshots) {
    queryClient.setQueryData(key, data);
  }
}

function patchSync(
  queryClient: QueryClient,
  patch: (sync: SyncResponse) => SyncResponse,
): SyncSnapshot {
  const snapshots = syncSnapshots(queryClient);
  for (const [key, data] of snapshots) {
    if (data) queryClient.setQueryData(key, patch(data));
  }
  return snapshots;
}

/** Toggle a routine completion for the viewed Singapore date. */
export function useToggleRoutine(date: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (routineId: string) =>
      apiClient.post<{ isDone: boolean }>(
        `/api/v1/routines/${encodeURIComponent(routineId)}/completions/toggle`,
        { date },
      ),
    onMutate: async (routineId) => {
      await queryClient.cancelQueries({ queryKey: ['sync'] });
      const snapshots = patchSync(queryClient, (sync) => ({
        ...sync,
        routines: sync.routines.map((routine) =>
          routine.id === routineId ? { ...routine, isDone: !routine.isDone } : routine,
        ),
      }));
      return { snapshots };
    },
    onError: (_error, _routineId, context) => {
      if (context) restoreSync(queryClient, context.snapshots);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['sync'] }),
  });
}

export function useToggleTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (taskId: string) =>
      apiClient.post<Task>(`/api/v1/tasks/${encodeURIComponent(taskId)}/toggle`),
    onMutate: async (taskId) => {
      await queryClient.cancelQueries({ queryKey: ['sync'] });
      const snapshots = patchSync(queryClient, (sync) => ({
        ...sync,
        tasks: sync.tasks.map((task) =>
          task.id === taskId
            ? { ...task, status: task.status === 'done' ? 'pending' : 'done' }
            : task,
        ),
      }));
      return { snapshots };
    },
    onError: (_error, _taskId, context) => {
      if (context) restoreSync(queryClient, context.snapshots);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['sync'] }),
  });
}

export function useAddTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTaskInput) => apiClient.post<Task>('/api/v1/tasks', input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['sync'] }),
  });
}

/** Repeating work is a routine; only admins and owners may create one. */
export function useAddRoutine() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateRoutineInput) => apiClient.post<Routine>('/api/v1/routines', input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qk.routines() });
      return queryClient.invalidateQueries({ queryKey: ['sync'] });
    },
  });
}

// ─── Shopping ──────────────────────────────────────────────────────────

function shoppingSnapshots(queryClient: QueryClient): Array<[readonly unknown[], GroceryItem[] | undefined]> {
  return queryClient.getQueriesData<GroceryItem[]>({ queryKey: ['shopping'] });
}

export function useAddGroceryItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; count?: number }) =>
      apiClient.post<GroceryItem>('/api/v1/grocery-items', input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['shopping'] });
      void queryClient.invalidateQueries({ queryKey: ['sync'] });
    },
  });
}

/** Buy/unbuy a row. The bought date window is enforced by the API query. */
export function useToggleGroceryBought() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (item: GroceryItem) =>
      apiClient.post<GroceryItem>(
        `/api/v1/grocery-items/${encodeURIComponent(item.id)}/${item.status === 'bought' ? 'unbought' : 'bought'}`,
      ),
    onMutate: async (item) => {
      await queryClient.cancelQueries({ queryKey: ['shopping'] });
      const snapshots = shoppingSnapshots(queryClient);
      for (const [key, data] of snapshots) {
        if (!data) continue;
        queryClient.setQueryData(
          key,
          data.map((row) =>
            row.id === item.id
              ? {
                  ...row,
                  status: row.status === 'bought' ? 'pending' : 'bought',
                  boughtAt: row.status === 'bought' ? null : Date.now(),
                }
              : row,
          ),
        );
      }
      return { snapshots };
    },
    onError: (_error, _item, context) => {
      for (const [key, data] of context?.snapshots ?? []) {
        queryClient.setQueryData(key, data);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['shopping'] });
      void queryClient.invalidateQueries({ queryKey: ['sync'] });
    },
  });
}

export function useAdjustGroceryCount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, delta }: { itemId: string; delta: -1 | 1 }) =>
      apiClient.post<GroceryItem>(
        `/api/v1/grocery-items/${encodeURIComponent(itemId)}/count`,
        { delta },
      ),
    onMutate: async ({ itemId, delta }) => {
      await queryClient.cancelQueries({ queryKey: ['shopping'] });
      const snapshots = shoppingSnapshots(queryClient);
      for (const [key, data] of snapshots) {
        if (!data) continue;
        queryClient.setQueryData(
          key,
          data.map((row) =>
            row.id === itemId ? { ...row, count: Math.max(1, (row.count ?? 1) + delta) } : row,
          ),
        );
      }
      return { snapshots };
    },
    onError: (_error, _variables, context) => {
      for (const [key, data] of context?.snapshots ?? []) {
        queryClient.setQueryData(key, data);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['shopping'] }),
  });
}

// ─── Notes ─────────────────────────────────────────────────────────────

export interface CreateNoteInput {
  title: string;
  content?: string;
  photoId?: string | null;
  thumbnailPhotoId?: string | null;
}

export function useCreateNote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateNoteInput) =>
      apiClient.post<Page>('/api/v1/pages', {
        title: input.title,
        type: 'item',
        content: input.content ?? '',
        photoId: input.photoId ?? null,
        thumbnailPhotoId: input.thumbnailPhotoId ?? null,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['pages'] }),
  });
}

// ─── Recipes ───────────────────────────────────────────────────────────

/** Adds the lines that are not already waiting to be bought. Gives back the new ones. */
function useAddToShopping<T>(linesOf: (from: T) => string[]) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (from: T) => {
      const names = linesOf(from)
        .map((line) => line.trim().slice(0, 200))
        .filter((name) => name.length > 0)
        .slice(0, 300);
      if (names.length === 0) throw new Error('This recipe has no ingredients');
      return apiClient.post<GroceryItem[]>('/api/v1/grocery-items/batch', { names });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['shopping'] });
      void queryClient.invalidateQueries({ queryKey: ['sync'] });
    },
  });
}

export const useAddRecipeToShopping = () =>
  useAddToShopping((detail: RecipeDetail) => detail.ingredients.map(({ text }) => text));

export const useAddLinesToShopping = () => useAddToShopping((lines: string[]) => lines);

export function useGroceryItem(itemId: string | undefined) {
  return useQuery({
    queryKey: ['grocery-item', itemId ?? ''] as const,
    queryFn: ({ signal }) =>
      apiClient.get<GroceryItem>(`/api/v1/grocery-items/${encodeURIComponent(itemId!)}`, { signal }),
    enabled: Boolean(itemId),
  });
}

export function useRoutines() {
  return useQuery({
    queryKey: qk.routines(),
    queryFn: ({ signal }) =>
      apiClient.get<Routine[]>('/api/v1/routines', {
        signal,
        query: { active: true },
      }),
  });
}

// ─── Meals ─────────────────────────────────────────────────────────────

const PLANNED_DISHES = '/api/v1/planned-dishes';

export function usePlannedDishes(range: DateRange) {
  return useQuery({
    queryKey: qk.plannedDishes(range),
    queryFn: ({ signal }) =>
      apiClient.get<PlannedDish[]>(PLANNED_DISHES, { signal, query: { ...range } }),
    refetchInterval: 15_000,
  });
}

function useChangePlan<TInput, TResult>(change: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['planned-dishes'] }),
  });
}

/** Adding one dish and confirming a whole plan are the same call. */
export const useSaveDishes = () =>
  useChangePlan((input: SaveDishesInput) => apiClient.post<PlannedDish[]>(PLANNED_DISHES, input));

export const useLinkRecipe = () =>
  useChangePlan(({ dishId, recipeId }: { dishId: string; recipeId: string }) =>
    apiClient.patch<PlannedDish>(`${PLANNED_DISHES}/${encodeURIComponent(dishId)}`, { recipeId }),
  );

export const useRemoveDish = () =>
  useChangePlan((dishId: string) =>
    apiClient.delete<void>(`${PLANNED_DISHES}/${encodeURIComponent(dishId)}`),
  );

export const useResetPlan = () =>
  useChangePlan((range: DateRange) =>
    apiClient.delete<void>(PLANNED_DISHES, { query: { ...range } }),
  );

/** Dish ideas. The server saves nothing. */
export const suggestMeals = (input: SuggestMealsInput, signal: AbortSignal) =>
  apiClient.post<SuggestedDish[]>('/api/v1/meal-suggestions', input, { signal });

/** Things bought in the last two weeks. */
export function useRecentlyBought() {
  return useQuery({
    queryKey: qk.recentlyBought(),
    queryFn: ({ signal }) => apiClient.get<string[]>('/api/v1/grocery-items/recent', { signal }),
  });
}
