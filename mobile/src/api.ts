import { useAuth } from '@clerk/expo';
import type { ImageSource } from 'expo-image';
import { keepPreviousData, useMutation, useMutationState, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { AppError, createApiClient, type ApiClient } from '@bluetape/core/api';
import type {
  DateRange,
  PlannedDish,
  SaveDishesInput,
  SuggestedDish,
  SuggestMealsInput,
} from '@bluetape/core/contracts/meals';
import type {
  AcceptInviteResult,
  AccountDeletionPreview,
  AddPersonInput,
  CreateLoginInput,
  EnsureProfileInput,
  FamilyContents,
  FamilyDetail,
  FamilyMember,
  FamilySummary,
  GroceryItem,
  InviteLookup,
  InviteTokenResponse,
  Page,
  Profile,
  Recipe,
  RecipeDetail,
  Routine,
  SearchResponse,
  SyncResponse,
  Task,
  UpdateMemberInput,
  UploadedFile,
} from '@bluetape/core/contracts';
import type { SavePageInput, WikiTarget } from '@bluetape/core/contracts/pages';
import type {
  CreateRecipeImportResult,
  PublishRecipeImportInput,
  RecipeImportDetail,
  RecipeImportJob,
  RecipeImportRow,
} from '@bluetape/core/contracts/recipes';
import {
  MAX_TRANSLATION_FIELDS,
  TRANSLATION_BATCH,
  type TranslationFieldRef,
  type TranslationReadResponse,
  type TranslationRequestResponse,
} from '@bluetape/core/contracts/translations';
import type { Schedule } from '@bluetape/core/schedule';
import { wikiTargetKey, type LinkTarget } from '@bluetape/core/wiki';
import { groceryCount, grocerySize, type NewGroceryItem } from '@bluetape/core/contracts/grocery';
import type { PantryItem } from '@bluetape/core/contracts/pantry';
import type { Alarm } from '@bluetape/core/contracts/alarms';
import type { QuietHours } from '@bluetape/core/contracts/profile';
import type { Reminder } from '@bluetape/core/contracts/today';
import type { ItemPhoto, SaveItemPhotoInput } from '@bluetape/core/contracts/itemPhotos';
import { todayInSingapore } from './dates';
import { fieldKey } from './recipeLanguage';
import { textKey, type FamilyText } from './familyText';
import { routineItem, taskItem, type WorkItem, type WorkKind } from './day';
import { runUnlessUndone, settleUndo } from './undo';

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

/** For AI, which the server gives up to a minute, and for deleting an account's photos. */
export const SLOW_TIME_LIMIT_MS = 70_000;

type TokenGetter = () => Promise<string | null>;

let tokenGetter: TokenGetter | null = null;

export function setApiTokenGetter(getter: TokenGetter | null): void {
  tokenGetter = getter;
}

export async function getToken(): Promise<string | null> {
  return tokenGetter ? tokenGetter() : null;
}

/** Where the app reads and saves: the server or, without an account, this phone. */
export interface DataSource {
  client: ApiClient;
  /** Keeps a photo and gives its ID. */
  saveImage: (uri: string) => Promise<string>;
  /** What to show a photo from. Null when nobody is signed in to see it. */
  imageSource: (fileId: string) => Promise<ImageSource | null>;
}

const server: DataSource = {
  client: createApiClient({
    baseUrl: apiBaseUrl || 'http://127.0.0.1:3000',
    mode: 'bearer',
    getToken: () => getToken(),
  }),
  saveImage: async (uri) => (await uploadImage(uri)).fileId,
  // Family photos are private, so each needs the token.
  imageSource: async (fileId) => {
    const token = await getToken();
    return token
      ? {
          uri: `${apiBaseUrl}/api/v1/files/${encodeURIComponent(fileId)}`,
          headers: { Authorization: `Bearer ${token}` },
        }
      : null;
  },
};

let source = server;

/** Null goes back to the server. */
export function setDataSource(next: DataSource | null): void {
  source = next ?? server;
}

export const saveImage = (uri: string) => source.saveImage(uri);
export const imageSource = (fileId: string) => source.imageSource(fileId);

export const apiClient: ApiClient = {
  get: (path, options) => source.client.get(path, options),
  post: (path, body, options) => source.client.post(path, body, options),
  put: (path, body, options) => source.client.put(path, body, options),
  patch: (path, body, options) => source.client.patch(path, body, options),
  delete: (path, options) => source.client.delete(path, options),
};

/** Deletes one thing. If it is already gone, such as after a lost reply, that is done too. */
async function remove(path: string): Promise<void> {
  try {
    await apiClient.delete(path);
  } catch (error) {
    if (!(error instanceof AppError && error.status === 404)) throw error;
  }
}

/**
 * Takes a row off its list at the tap. It stays hidden while it is being deleted,
 * also from a refresh that started earlier, and comes back only if that fails or
 * is undone. `removeRow` gives false then.
 */
function useRemoveRow<T extends { id: string }>(
  listKey: string,
  removeRow: (row: T) => Promise<boolean | void>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ['remove', listKey],
    mutationFn: removeRow,
    onSuccess: async (removed, { id }) => {
      if (removed === false) return;
      // A list read before the deletion would bring the row back.
      await queryClient.cancelQueries({ queryKey: [listKey] });
      queryClient.setQueriesData<Array<{ id: string }>>({ queryKey: [listKey] }, (rows) =>
        rows?.filter((row) => row.id !== id),
      );
      void queryClient.invalidateQueries({ queryKey: [listKey] });
      void queryClient.invalidateQueries({ queryKey: ['sync'] });
    },
  });
}

/** The rows of a list without those being deleted. */
function useKeptRows<T extends { id: string }>(listKey: string) {
  const leaving = useMutationState({
    filters: { mutationKey: ['remove', listKey], status: 'pending' },
    select: ({ state }) => (state.variables as T).id,
  });
  return (rows: T[]) => rows.filter(({ id }) => !leaving.includes(id));
}

/** The rows of a list that could not be deleted the last time that was tried. */
function useNotRemoved(listKey: string): string[] {
  const tries = useMutationState({
    filters: { mutationKey: ['remove', listKey] },
    select: ({ state }) => ({ id: (state.variables as { id: string }).id, status: state.status }),
  });
  const last = new Map(tries.map(({ id, status }) => [id, status]));
  return [...last].filter(([, status]) => status === 'error').map(([id]) => id);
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
  itemPhotos: () => ['item-photos'] as const,
  shopping: (currentDate: string) => ['shopping', currentDate] as const,
  pantry: () => ['pantry'] as const,
  notes: () => ['pages', 'item'] as const,
  page: (id: string) => ['page', id] as const,
  rules: () => ['pages', 'rule'] as const,
  recipes: () => ['recipes'] as const,
  recipe: (id: string) => ['recipe', id] as const,
  recipeImports: () => ['recipe-imports'] as const,
  recipeImport: (id: string) => ['recipe-imports', id] as const,
  plannedDishes: (range: DateRange) => ['planned-dishes', range.from, range.to] as const,
  recentlyBought: () => ['recently-bought'] as const,
  search: (query: string) => ['search', query] as const,
  linkTargets: () => ['link-targets'] as const,
  members: (familyId: string) => ['members', familyId] as const,
  profile: () => ['profile'] as const,
  families: () => ['families'] as const,
  accountDeletion: () => ['account-deletion'] as const,
  family: (familyId: string) => ['families', familyId] as const,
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

/** The person's own profile, or null until they have set it up. */
export function useProfile() {
  const { isSignedIn } = useAuth();
  return useQuery({
    enabled: Boolean(isSignedIn),
    queryKey: qk.profile(),
    queryFn: ({ signal }) => apiClient.get<Profile | null>('/api/v1/profile', { signal }),
  });
}

/** Sets a new person up. Everything else on the server needs their profile first. */
export function useSetUpProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: EnsureProfileInput) =>
      apiClient.post<Profile>('/api/v1/profile/ensure', input),
    onSuccess: (profile) => queryClient.setQueryData(qk.profile(), profile),
  });
}

/** What deleting the account does to the families the person owns. */
export function useAccountDeletion() {
  return useQuery({
    queryKey: qk.accountDeletion(),
    queryFn: ({ signal }) =>
      apiClient.get<AccountDeletionPreview>('/api/v1/account/deletion', { signal }),
    staleTime: 0,
  });
}

/** One household, with its invite code for owners and admins. */
export function useFamily(familyId: string | undefined) {
  return useQuery({
    enabled: Boolean(familyId),
    queryKey: qk.family(familyId ?? ''),
    queryFn: ({ signal }) =>
      apiClient.get<FamilyDetail>(`/api/v1/families/${encodeURIComponent(familyId!)}`, { signal }),
  });
}

/**
 * Changes which family is on show. Everything held was the last family's, so
 * it all goes and what is on screen loads again.
 */
function useOpenFamily<TInput, TResult>(change: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: change, onSuccess: () => queryClient.resetQueries() });
}

export const useCreateFamily = () =>
  useOpenFamily((name: string) => apiClient.post<FamilyDetail>('/api/v1/families', { name }));

/** The link that gets shared. */
export const inviteLink = (token: string) => `${apiBaseUrl}/invite/${token}`;

const invitePath = (token: string) => `/api/v1/invites/${encodeURIComponent(token)}`;

export const lookUpInvite = (token: string, signal?: AbortSignal) =>
  apiClient.get<InviteLookup>(invitePath(token), { signal });

export function useInvite(token: string) {
  return useQuery({
    queryKey: ['invite', token],
    queryFn: ({ signal }) => lookUpInvite(token, signal),
    retry: false,
  });
}

/** Joins, or opens the family for someone already in it. Without a name, the profile's is used. */
export const useJoinFamily = () =>
  useOpenFamily(({ token, displayName }: { token: string; displayName?: string }) =>
    apiClient.post<AcceptInviteResult>(`${invitePath(token)}/accept`, { displayName }),
  );

export const useSwitchFamily = () =>
  useOpenFamily((familyId: string) => apiClient.post<FamilyDetail>(familyPath(familyId, '/current')));

export const useLeaveFamily = () =>
  useOpenFamily((familyId: string) => apiClient.post<void>(familyPath(familyId, '/leave')));

export const useDeleteFamily = () =>
  useOpenFamily((familyId: string) =>
    apiClient.delete<void>(familyPath(familyId), { timeLimitMs: SLOW_TIME_LIMIT_MS }),
  );

export function useFamilyContents(familyId: string | undefined) {
  return useQuery({
    queryKey: ['family-contents', familyId ?? ''],
    queryFn: ({ signal }) =>
      apiClient.get<FamilyContents>(familyPath(familyId!, '/contents'), { signal }),
    enabled: Boolean(familyId),
    staleTime: 0,
  });
}

export function useSync(date = todayInSingapore()) {
  const currentDate = todayInSingapore();
  return useQuery({
    queryKey: qk.sync(date, currentDate),
    queryFn: ({ signal }) =>
      apiClient.get<SyncResponse>('/api/v1/sync', {
        signal,
        // Late work belongs on today, not on every day after it was due.
        query: { date, currentDate, includeUndated: date === currentDate },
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
    select: useKeptRows<GroceryItem>('shopping'),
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

/** What changes when the family's name, code or people change. */
function useChangeFamily<TInput, TResult>(change: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: () =>
      Promise.all(
        // Work too: tasks of someone who goes are handed back.
        ['families', 'members', 'sync', 'work'].map((root) =>
          queryClient.invalidateQueries({ queryKey: [root] }),
        ),
      ),
  });
}

const familyPath = (familyId: string, rest = '') =>
  `/api/v1/families/${encodeURIComponent(familyId)}${rest}`;

export const useRenameFamily = (familyId: string) =>
  useChangeFamily((name: string) => apiClient.patch<FamilyDetail>(familyPath(familyId), { name }));

export const useNewInviteCode = (familyId: string) =>
  useChangeFamily((_: void) =>
    apiClient.post<{ inviteToken: string }>(familyPath(familyId, '/invite-token')),
  );

export const useUpdateMember = (familyId: string) =>
  useChangeFamily(({ userId, ...input }: UpdateMemberInput & { userId: string }) =>
    apiClient.patch<FamilyMember>(
      familyPath(familyId, `/members/${encodeURIComponent(userId)}`),
      input,
    ),
  );

export const useRemoveMember = (familyId: string) =>
  useChangeFamily((userId: string) =>
    remove(familyPath(familyId, `/members/${encodeURIComponent(userId)}`)),
  );

const personPath = (familyId: string, userId: string, rest = '') =>
  familyPath(familyId, `/people/${encodeURIComponent(userId)}${rest}`);

/** Adds someone by name, before they join. */
export const useAddPerson = (familyId: string) =>
  useChangeFamily((input: AddPersonInput) =>
    apiClient.post<FamilyMember>(familyPath(familyId, '/people'), input),
  );

export const useRenamePerson = (familyId: string, userId: string) =>
  useChangeFamily((displayName: string) =>
    apiClient.patch<FamilyMember>(personPath(familyId, userId), { displayName }),
  );

/** A new link for someone who hasn't joined. The ones before it work until they are replaced. */
export const useInvitePerson = (familyId: string, userId: string) =>
  useChangeFamily(({ replace }: { replace: boolean }) =>
    apiClient.post<InviteTokenResponse>(personPath(familyId, userId, '/invite'), { replace }),
  );

/** The member is the person who was waited for, and takes over their place. */
export const useMergePerson = (familyId: string, userId: string) =>
  useChangeFamily((waitingUserId: string) =>
    apiClient.post<FamilyMember>(
      familyPath(familyId, `/members/${encodeURIComponent(userId)}/merge`),
      { waitingUserId },
    ),
  );

/** The member is none of the people waited for. */
export const useSettleMember = (familyId: string, userId: string) =>
  useChangeFamily((_: void) =>
    apiClient.post<FamilyMember>(
      familyPath(familyId, `/members/${encodeURIComponent(userId)}/settle`),
    ),
  );

export const useCreateLogin = (familyId: string) =>
  useChangeFamily((input: CreateLoginInput) =>
    apiClient.post<FamilyMember>(familyPath(familyId, '/logins'), input),
  );

export const useResetPassword = (familyId: string) =>
  useMutation({
    mutationFn: ({ userId, password }: { userId: string; password: string }) =>
      apiClient.post<void>(
        familyPath(familyId, `/members/${encodeURIComponent(userId)}/password`),
        { password },
      ),
  });

export function useSearch(query: string) {
  const q = query.trim();
  return useQuery({
    queryKey: qk.search(q),
    queryFn: ({ signal }) =>
      apiClient.get<SearchResponse>('/api/v1/search', { signal, query: { q } }),
    enabled: q.length > 0,
    placeholderData: keepPreviousData,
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

/** Allows or stops AI for the signed-in person. */
export function useSetAiConsent() {
  const queryClient = useQueryClient();
  return useMutation({
    /** The screen a yes was given on (`AI_CONSENT`), or null for a no. */
    mutationFn: (screen: number | null) =>
      apiClient.patch<Profile>(
        '/api/v1/profile',
        screen === null ? { aiConsent: false } : { aiConsent: true, aiConsentVersion: screen },
      ),
    onSuccess: async ({ aiConsent, aiConsentVersion }) => {
      // An answer from before the change would put the old one back.
      await queryClient.cancelQueries({ queryKey: ['sync'] });
      patchSync(queryClient, (sync) => ({ ...sync, profile: { ...sync.profile, aiConsent, aiConsentVersion } }));
    },
  });
}

/** When alarms from others only show a notification on the person's phones. */
export function useSetQuietHours() {
  const queryClient = useQueryClient();
  return useMutation({
    // In order, so that the last of several quick taps wins.
    scope: { id: 'quiet-hours' },
    mutationFn: (quietHours: QuietHours | null) =>
      apiClient.patch<Profile>('/api/v1/profile', { quietHours }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['sync'] }),
  });
}

/** Refetches everything a change to a task or routine shows up in. */
function refreshWork(queryClient: QueryClient) {
  return Promise.all(
    ['sync', 'work'].map((root) => queryClient.invalidateQueries({ queryKey: [root] })),
  );
}

/** Ticks work off, or back on. A routine is ticked for one day only. */
export function useToggleWork() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, id, day }: { kind: WorkKind; id: string; day: string }) =>
      kind === 'task'
        ? apiClient.post(`/api/v1/tasks/${encodeURIComponent(id)}/toggle`)
        : apiClient.post(`/api/v1/routines/${encodeURIComponent(id)}/completions/toggle`, {
            date: day,
          }),
    onMutate: async ({ kind, id, day }) => {
      await queryClient.cancelQueries({ queryKey: ['sync'] });
      const snapshots = patchSync(queryClient, (sync) => {
        if (kind === 'task') {
          return {
            ...sync,
            tasks: sync.tasks.map((task) =>
              task.id === id
                ? { ...task, status: task.status === 'done' ? 'pending' : 'done' }
                : task,
            ),
          };
        }
        if (sync.date !== day) return sync;
        return {
          ...sync,
          routines: sync.routines.map((routine) =>
            routine.id === id ? { ...routine, isDone: !routine.isDone } : routine,
          ),
        };
      });
      return { snapshots };
    },
    onError: (_error, _work, context) => {
      if (context) restoreSync(queryClient, context.snapshots);
    },
    onSettled: () => refreshWork(queryClient),
  });
}

/** One task or routine. */
export function useWorkItem(kind: WorkKind, id: string | undefined) {
  return useQuery({
    queryKey: ['work', kind, id ?? ''],
    queryFn: async ({ signal }) => {
      const path = `/api/v1/${kind}s/${encodeURIComponent(id!)}`;
      if (kind === 'task') {
        const task = await apiClient.get<Task>(path, { signal });
        return { item: taskItem(task), createdBy: task.createdBy, task, pageId: null };
      }
      const routine = await apiClient.get<Routine>(path, { signal });
      return {
        item: routineItem(routine),
        createdBy: routine.createdBy,
        task: null,
        /** The note that old repeating work belongs to. */
        pageId: routine.pageId,
      };
    },
    enabled: Boolean(id),
  });
}

/** The alarm of one piece of work on a day. Null when none is planned yet. */
export function useWorkAlarm(kind: WorkKind, id: string, date: string, enabled: boolean) {
  return useQuery({
    enabled,
    queryKey: ['work', 'alarm', kind, id, date],
    queryFn: ({ signal }) =>
      apiClient.get<Alarm | null>('/api/v1/alarms', { signal, query: { kind, id, date } }),
    refetchInterval: 5_000,
  });
}

/** How one alarm went. */
export function useAlarm(id: string) {
  return useQuery({
    queryKey: ['work', 'alarm', id],
    queryFn: ({ signal }) =>
      apiClient.get<Alarm>(`/api/v1/alarms/${encodeURIComponent(id)}`, { signal }),
    refetchInterval: 5_000,
  });
}

/** Unfinished tasks and every routine. Only admins and owners get paused ones. */
export function useAllWork(role: SyncResponse['role'] | undefined) {
  return useQuery({
    queryKey: ['work', 'all', role ?? ''],
    queryFn: async ({ signal }) => {
      const [tasks, routines] = await Promise.all([
        apiClient.get<Task[]>('/api/v1/tasks', { signal, query: { status: 'pending' } }),
        apiClient.get<Routine[]>('/api/v1/routines', {
          signal,
          query: { active: role === 'user' },
        }),
      ]);
      return [...tasks.map(taskItem), ...routines.map((routine) => routineItem(routine))];
    },
    enabled: Boolean(role),
  });
}

export interface WorkInput {
  title: string;
  note: string | null;
  assigneeId: string | null;
  timeOfDay: string | null;
  reminder: Reminder | null;
  dueDate: string | null;
  /** Null for a one-off. */
  schedule: Schedule | null;
}

/**
 * Adds work, or saves changes to `existing`. One-offs and repeats live in
 * different tables, so switching between them adds the new one before the old
 * one goes: a failure part-way leaves a double, never a loss.
 */
async function saveWork({
  existing,
  input,
}: {
  existing?: { kind: WorkKind; id: string };
  input: WorkInput;
}): Promise<WorkItem> {
  const { title, note, assigneeId, timeOfDay, reminder, dueDate, schedule } = input;
  const kind: WorkKind = schedule ? 'routine' : 'task';
  const body = schedule
    ? {
        title,
        description: note,
        assigneeId,
        timeOfDay,
        reminder,
        frequency: schedule.frequency,
        daysOfWeek: schedule.daysOfWeek,
        dayOfMonth: schedule.dayOfMonth,
      }
    : { title, note, assigneeId, timeOfDay, reminder, dueDate };
  const path = `/api/v1/${kind}s`;
  const saved =
    existing?.kind === kind
      ? await apiClient.patch<Task | Routine>(`${path}/${encodeURIComponent(existing.id)}`, body)
      : await apiClient.post<Task | Routine>(path, body);
  if (existing && existing.kind !== kind) await removeWork(existing);
  return schedule ? routineItem(saved as Routine) : taskItem(saved as Task);
}

export function useSaveWork() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: saveWork,
    onSettled: () => refreshWork(queryClient),
  });
}

/**
 * Adds several pieces of work, one after another. `onSaved` hears of each, so
 * that trying again after a failure part-way adds only the rest.
 */
export function useAddWork() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      inputs,
      onSaved,
    }: {
      inputs: WorkInput[];
      onSaved: (saved: WorkItem, index: number) => void;
    }) => {
      for (const [index, input] of inputs.entries()) onSaved(await saveWork({ input }), index);
    },
    onSettled: () => refreshWork(queryClient),
  });
}

export function usePauseRoutine() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, paused }: { id: string; paused: boolean }) =>
      apiClient.patch<Routine>(`/api/v1/routines/${encodeURIComponent(id)}`, {
        isActive: !paused,
      }),
    onSettled: () => refreshWork(queryClient),
  });
}

function removeWork({ kind, id }: { kind: WorkKind; id: string }) {
  return remove(`/api/v1/${kind}s/${encodeURIComponent(id)}`);
}

export function useRemoveWork() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: removeWork,
    // Not `refreshWork`: the page of what was just deleted is still open.
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['work', 'all'] });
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

/** One more or one less. The number moves at once and the server has the last word. */
export function useAdjustGroceryCount() {
  const queryClient = useQueryClient();
  const show = (id: string, delta: number) =>
    queryClient.setQueriesData<GroceryItem[]>({ queryKey: ['shopping'] }, (rows) =>
      rows?.map((row) =>
        row.id === id
          ? { ...row, count: Math.max(1, groceryCount(row) + delta), quantity: grocerySize(row) }
          : row,
      ),
    );
  return useMutation({
    // In order, so quick taps all count.
    scope: { id: 'grocery-count' },
    mutationFn: ({ id, delta }: { id: string; delta: 1 | -1 }) =>
      apiClient.post<GroceryItem>(`/api/v1/grocery-items/${encodeURIComponent(id)}/count`, {
        delta,
      }),
    onMutate: async ({ id, delta }) => {
      await queryClient.cancelQueries({ queryKey: ['shopping'] });
      show(id, delta);
    },
    onError: (_error, { id, delta }) => {
      show(id, -delta);
    },
    onSettled: () => {
      // Another tap is still on its way: its answer would be stale here.
      if (queryClient.isMutating({ mutationKey: ['grocery-count'] }) > 1) return undefined;
      return queryClient.invalidateQueries({ queryKey: ['shopping'] });
    },
    mutationKey: ['grocery-count'],
  });
}

const removeGroceryItem = (id: string, onlyBought = false) =>
  remove(`/api/v1/grocery-items/${encodeURIComponent(id)}${onlyBought ? '?onlyBought=true' : ''}`);

export const useRemoveGroceryItem = () =>
  useRemoveRow('shopping', ({ id }: { id: string }) => removeGroceryItem(id));

/** Deletes once the time to undo it is over. It is off the list from the start. */
export const useDropGroceryItem = () =>
  useRemoveRow('shopping', ({ id, name, bought }: { id: string; name: string; bought: boolean }) =>
    // Unticked on another phone in the meantime means that it is needed after all.
    runUnlessUndone(name, () => removeGroceryItem(id, bought)),
  );

export const useGroceryNotDeleted = () => useNotRemoved('shopping');

// ─── Pantry ────────────────────────────────────────────────────────────

/** What the family keeps at home. */
export function usePantry() {
  return useQuery({
    queryKey: qk.pantry(),
    queryFn: ({ signal }) => apiClient.get<PantryItem[]>('/api/v1/pantry', { signal }),
    select: useKeptRows<PantryItem>('pantry'),
    staleTime: 0,
  });
}

export function useAddToPantry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => {
      // Taking the same thing out must not finish after this.
      await settleUndo();
      return apiClient.post<PantryItem>('/api/v1/pantry', { name });
    },
    onSuccess: (added) => {
      queryClient.setQueryData<PantryItem[]>(
        qk.pantry(),
        (items) => items && [added, ...items.filter(({ id }) => id !== added.id)],
      );
      return queryClient.invalidateQueries({ queryKey: qk.pantry() });
    },
  });
}

/** Takes it out once the time to undo that is over. It is off the list from the start. */
export const useDropFromPantry = () =>
  useRemoveRow('pantry', ({ id, name }: { id: string; name: string }) =>
    runUnlessUndone(name, () => remove(`/api/v1/pantry/${encodeURIComponent(id)}`)),
  );

export const usePantryNotDeleted = () => useNotRemoved('pantry');

/** The family's own photos of things to buy, by `itemKey`. */
export function useItemPhotos() {
  return useQuery({
    queryKey: qk.itemPhotos(),
    queryFn: ({ signal }) => apiClient.get<ItemPhoto[]>('/api/v1/item-photos', { signal }),
    select: (photos) => new Map(photos.map((photo) => [photo.item, photo])),
  });
}

export function useSaveItemPhoto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SaveItemPhotoInput) =>
      apiClient.put<ItemPhoto>('/api/v1/item-photos', input),
    onSuccess: (saved) => {
      queryClient.setQueryData<ItemPhoto[]>(qk.itemPhotos(), (photos = []) => [
        ...photos.filter(({ item }) => item !== saved.item),
        saved,
      ]);
    },
  });
}

// ─── Links ─────────────────────────────────────────────────────────────

/** Something of the family's that text can link to, with its small picture. */
export type FamilyTarget = LinkTarget & Pick<WikiTarget, 'photo'>;

/** What family text can link to: notes, house rules and saved recipes. */
export function useLinkTargets() {
  return useQuery({
    queryKey: qk.linkTargets(),
    queryFn: ({ signal }) => apiClient.get<WikiTarget[]>('/api/v1/wiki/targets', { signal }),
    // The server also lists each one by its title, for the web app.
    select: onlyById,
  });
}

const onlyById = (rows: WikiTarget[]): FamilyTarget[] =>
  rows.filter((row) => row.key === wikiTargetKey(row));

// ─── Notes ─────────────────────────────────────────────────────────────

/** Adds a note or rule, or saves changes to `pageId`. */
export function useSavePage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SavePageInput) => apiClient.post<Page>('/api/v1/pages', input),
    onSuccess: (page) => {
      queryClient.setQueryData(qk.page(page.id), page);
      // Pinned rules show on Today.
      void queryClient.invalidateQueries({ queryKey: ['sync'] });
      return queryClient.invalidateQueries({ queryKey: ['pages'] });
    },
  });
}

export function useRemovePage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (pageId: string) =>
      remove(`/api/v1/pages/${encodeURIComponent(pageId)}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['sync'] });
      return queryClient.invalidateQueries({ queryKey: ['pages'] });
    },
  });
}

// ─── Recipes ───────────────────────────────────────────────────────────

/** Adds what is not already waiting to be bought. Gives back the new ones. */
export function useAddToShopping() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (items: NewGroceryItem[]) => {
      // The server skips what is on the list, so a deleted item has to be gone first.
      await settleUndo();
      return apiClient.post<GroceryItem[]>('/api/v1/grocery-items/batch', {
        items: items.slice(0, 300),
      });
    },
    onSuccess: (added) => {
      queryClient.setQueriesData<GroceryItem[]>(
        { queryKey: ['shopping'] },
        (items) => items && [...items, ...added],
      );
    },
    // Also after a lost reply: the list then shows what did get on it.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['sync'] });
      return queryClient.invalidateQueries({ queryKey: ['shopping'] });
    },
  });
}

/** Imports still being read, waiting for a check, or failed. */
export function useRecipeImports() {
  return useQuery({
    queryKey: qk.recipeImports(),
    queryFn: ({ signal }) => apiClient.get<RecipeImportRow[]>('/api/v1/recipe-imports', { signal }),
    refetchInterval: ({ state }) => (state.data?.some(isImporting) ? 2_000 : 10_000),
  });
}

const importPath = (jobId: string) => `/api/v1/recipe-imports/${encodeURIComponent(jobId)}`;

export const isImporting = ({ status }: Pick<RecipeImportJob, 'status'>): boolean =>
  status === 'queued' || status === 'processing';

export function useRecipeImport(jobId: string) {
  return useQuery({
    queryKey: qk.recipeImport(jobId),
    queryFn: ({ signal }) => apiClient.get<RecipeImportDetail>(importPath(jobId), { signal }),
    refetchInterval: ({ state }) => (state.data && isImporting(state.data.job) ? 2_000 : false),
  });
}

function useChangeRecipes<TInput, TResult>(change: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: () =>
      Promise.all(
        [qk.recipes(), qk.recipeImports()].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey, exact: true }),
        ),
      ),
  });
}

/** Starts an import, or finds the recipe the family already has for that link. */
export const useImportRecipe = () =>
  useChangeRecipes((url: string) =>
    apiClient.post<CreateRecipeImportResult>('/api/v1/recipe-imports', { url }),
  );

export function useRetryImport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (jobId: string) => apiClient.post<RecipeImportJob>(`${importPath(jobId)}/retry`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: qk.recipeImports() }),
  });
}

export const useDiscardImport = () =>
  useChangeRecipes((jobId: string) => remove(importPath(jobId)));

/** Saves a checked import as one of the family's recipes. */
export function usePublishImport() {
  const queryClient = useQueryClient();
  return useChangeRecipes(
    async ({ jobId, input }: { jobId: string; input: PublishRecipeImportInput }) => {
      const detail = await apiClient.post<RecipeDetail>(`${importPath(jobId)}/publish`, input);
      // Its page opens with what was just saved.
      queryClient.setQueryData(qk.recipe(detail.recipe.id), detail);
      return detail;
    },
  );
}

const recipePath = (recipeId: string) => `/api/v1/recipes/${encodeURIComponent(recipeId)}`;

export function useUpdateRecipe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ recipeId, input }: { recipeId: string; input: PublishRecipeImportInput }) =>
      apiClient.patch<RecipeDetail>(recipePath(recipeId), input),
    onSuccess: (detail) => {
      queryClient.setQueryData(qk.recipe(detail.recipe.id), detail);
      return queryClient.invalidateQueries({ queryKey: qk.recipes() });
    },
  });
}

export const useDeleteRecipe = () =>
  useChangeRecipes((recipeId: string) => remove(recipePath(recipeId)));

// ─── Translations ──────────────────────────────────────────────────────

function inGroups<T>(items: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size),
  );
}

async function readTranslations(
  fields: TranslationFieldRef[],
  targetLocale: string,
  signal?: AbortSignal,
) {
  const pages = await Promise.all(
    inGroups(fields, MAX_TRANSLATION_FIELDS).map((group) =>
      apiClient.post<TranslationReadResponse>(
        '/api/v1/translations/read',
        { fields: group, targetLocale },
        { signal },
      ),
    ),
  );
  const results = pages.flatMap((page) => page.results);
  return {
    texts: new Map(
      results.flatMap((result) =>
        result.state === 'ready' && result.translatedText
          ? [[fieldKey(result), result.translatedText] as const]
          : [],
      ),
    ),
    missing: fields.filter((field) =>
      results.some(
        (result) =>
          fieldKey(result) === fieldKey(field) &&
          (result.state === 'missing' || result.state === 'failed'),
      ),
    ),
  };
}

const translationsKey = (fields: TranslationFieldRef[], locale: string | null) =>
  ['translations', locale, fields.map(fieldKey).join()] as const;

/** Translations that already exist. Reading them never pays for new ones. */
export function useTranslations(fields: TranslationFieldRef[], locale: string | null) {
  return useQuery({
    queryKey: translationsKey(fields, locale),
    queryFn: ({ signal }) => readTranslations(fields, locale!, signal),
    enabled: Boolean(locale) && fields.length > 0,
  });
}

/** Translates what is missing, for someone who picked that language. */
export function useTranslate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ fields, locale }: { fields: TranslationFieldRef[]; locale: string }) => {
      const { missing } = await readTranslations(fields, locale);
      await Promise.all(
        inGroups(missing, TRANSLATION_BATCH).map((group) =>
          apiClient.post<TranslationRequestResponse>(
            '/api/v1/translations/request',
            { fields: group, targetLocale: locale, asked: true },
            { timeLimitMs: SLOW_TIME_LIMIT_MS },
          ),
        ),
      );
      const after = await readTranslations(fields, locale);
      queryClient.setQueryData(translationsKey(fields, locale), after);
      if (after.missing.length > 0) throw new Error('Some lines were not translated');
    },
  });
}

/** How many batches of new translations are asked for at once. */
const BATCHES_AT_ONCE = 3;

/**
 * The family's own words in the reader's language, by `textKey`. What has no
 * translation yet is translated once, for whoever reads that language, and only
 * for someone who allows AI.
 */
export function useWords(
  texts: FamilyText[],
  locale: string,
): ReadonlyMap<string, string> | undefined {
  const queryClient = useQueryClient();
  const allowed = useSync().data?.profile.aiConsent === true;
  const byField = new Map(texts.map((text) => [fieldKey(text.ref), textKey(text)]));
  const queryKey = ['words', locale, allowed, [...byField.values()].sort()] as const;

  return useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      const known = new Map<string, string>();
      const read = async (fields: TranslationFieldRef[]) => {
        const { texts: found, missing } = await readTranslations(fields, locale, signal);
        for (const [field, translated] of found) known.set(byField.get(field)!, translated);
        return missing;
      };
      const missing = await read(texts.map(({ ref }) => ref));
      if (!allowed) return known;
      const batches = inGroups(inGroups(missing, TRANSLATION_BATCH), BATCHES_AT_ONCE);
      for (const batch of batches) {
        // What is ready shows while the rest is on its way.
        queryClient.setQueryData(queryKey, new Map(known));
        await Promise.all(
          batch.map((fields) =>
            apiClient.post<TranslationRequestResponse>(
              '/api/v1/translations/request',
              { fields, targetLocale: locale, asked: true },
              { signal, timeLimitMs: SLOW_TIME_LIMIT_MS },
            ),
          ),
        );
        await read(batch.flat());
      }
      return known;
    },
    enabled: texts.length > 0,
    // An older text keeps its translation while a new one beside it gets its own.
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
    retry: false,
  }).data;
}

// ─── Meals ─────────────────────────────────────────────────────────────

const PLANNED_DISHES = '/api/v1/planned-dishes';

export function usePlannedDishes(range: DateRange) {
  return useQuery({
    queryKey: qk.plannedDishes(range),
    queryFn: ({ signal }) =>
      apiClient.get<PlannedDish[]>(PLANNED_DISHES, { signal, query: { ...range } }),
    select: useKeptRows<PlannedDish>('planned-dishes'),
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
  useRemoveRow('planned-dishes', ({ id }: { id: string }) =>
    remove(`${PLANNED_DISHES}/${encodeURIComponent(id)}`),
  );

export const useResetPlan = () =>
  useChangePlan((range: DateRange) =>
    apiClient.delete<void>(PLANNED_DISHES, { query: { ...range } }),
  );

/** Dish ideas. The server saves nothing. */
export const suggestMeals = (input: SuggestMealsInput, signal: AbortSignal) =>
  apiClient.post<SuggestedDish[]>('/api/v1/meal-suggestions', input, {
    signal,
    timeLimitMs: SLOW_TIME_LIMIT_MS,
  });

/** Things bought in the last two weeks. */
export function useRecentlyBought() {
  return useQuery({
    queryKey: qk.recentlyBought(),
    queryFn: ({ signal }) => apiClient.get<string[]>('/api/v1/grocery-items/recent', { signal }),
  });
}
