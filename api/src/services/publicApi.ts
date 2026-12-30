import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import { eq } from 'drizzle-orm';
import type {
  CreateGroceryItemInput,
  GroceryItem,
} from '@bluetape/core/contracts/grocery';
import type { Page } from '@bluetape/core/contracts/pages';
import type {
  CreateTaskInput,
  Task,
  TaskStatus,
} from '@bluetape/core/contracts/tasks';
import type {
  SearchResponse,
  SyncResponse,
} from '@bluetape/core/contracts/today';
import type { Database } from '../db/client.js';
import {
  familyMembers,
  groceryItems,
  tasks,
  userProfiles,
  users,
} from '../db/schema.js';
import { singaporeToday } from '../lib/date.js';
import { AppError } from '../lib/errors.js';
import { assertFamily } from './permissions.js';
import { addGroceryItem, listPendingGroceryItems, markGroceryItemBought } from './grocery.js';
import { listByType, save } from './pages.js';
import { searchFamily } from './search.js';
import { addTask, listTasks, toggleTaskDone } from './tasks.js';
import { getSync } from './today.js';

/**
 * Public API (`/api/v1/public/*`) domain layer.
 *
 * The API key's family is the only authority on these routes. Every
 * operation resolves the dedicated API-agent user for that family and then
 * calls the same L2/L3 services the app uses, so family membership and
 * service-level guards still apply. No request body or query parameter is
 * ever read for a family ID.
 */

export const API_AGENT_NAME = 'API Agent';

/** Deterministic per-family agent identity; mirrors the Convex agent. */
export function apiAgentUserId(familyId: string): string {
  return `api-agent:${familyId}`;
}

export function apiAgentProfileId(familyId: string): string {
  return `api-agent-profile:${familyId}`;
}

export function apiAgentMemberId(familyId: string): string {
  return `api-agent-member:${familyId}`;
}

/**
 * Ensures the API agent exists for `familyId`: a `users` row, an `en` /
 * `Asia/Singapore` profile whose active family is `familyId`, and an admin
 * `familyMembers` row. Idempotent and safe to call on every request.
 */
export async function ensureApiAgent(
  db: Database,
  familyId: string,
): Promise<string> {
  const userId = apiAgentUserId(familyId);
  const now = Date.now();

  await db
    .insert(users)
    .values({ id: userId, createdAt: now })
    .onConflictDoNothing();

  await db
    .insert(userProfiles)
    .values({
      id: apiAgentProfileId(familyId),
      userId,
      displayName: API_AGENT_NAME,
      locale: 'en',
      timezone: 'Asia/Singapore',
      currentFamilyId: familyId,
      autoTranslateEnabled: false,
      username: null,
    })
    .onConflictDoNothing();

  await db
    .insert(familyMembers)
    .values({
      id: apiAgentMemberId(familyId),
      familyId,
      userId,
      role: 'admin',
      displayName: API_AGENT_NAME,
      joinedAt: now,
      invitedBy: null,
    })
    .onConflictDoNothing();

  return userId;
}

/** A table that can be loaded by ID and whose rows carry `familyId`. */
export type ScopedTable = PgTable & {
  id: PgColumn;
  familyId: PgColumn;
};

/**
 * The only sanctioned by-ID fetch on the public surface. Missing rows and
 * rows belonging to another family are both 404, so IDs cannot be probed.
 */
export async function loadScoped<TRow extends { familyId: string }>(
  db: Database,
  table: ScopedTable,
  id: string,
  familyId: string,
  notFoundMessage: string,
): Promise<TRow> {
  const [row] = await db
    .select()
    .from(table)
    .where(eq(table.id, id))
    .limit(1);
  if (!row) {
    throw new AppError(404, 'not_found', notFoundMessage);
  }

  const scoped = row as TRow;
  assertFamily(scoped.familyId, familyId);
  return scoped;
}

// ─── Today ──────────────────────────────────────────────────────────

/**
 * The public Today aggregate. Mirrors Convex's `/api/today`: undated tasks
 * join the current Singapore day, and `currentDate` drives the completed /
 * bought-today windows.
 */
export async function getPublicToday(
  db: Database,
  familyId: string,
  date?: string,
): Promise<SyncResponse> {
  const userId = await ensureApiAgent(db, familyId);
  const currentDate = singaporeToday();
  return getSync(db, userId, {
    date,
    currentDate,
    includeUndated: (date ?? currentDate) === currentDate,
  });
}

// ─── Tasks ──────────────────────────────────────────────────────────

export async function listPublicTasks(
  db: Database,
  familyId: string,
  status?: TaskStatus,
): Promise<Task[]> {
  const userId = await ensureApiAgent(db, familyId);
  return listTasks(db, userId, familyId, status ? { status } : {});
}

export async function createPublicTask(
  db: Database,
  familyId: string,
  input: CreateTaskInput,
): Promise<Task> {
  const userId = await ensureApiAgent(db, familyId);
  return addTask(db, userId, familyId, input);
}

export async function togglePublicTask(
  db: Database,
  familyId: string,
  taskId: string,
): Promise<Task> {
  const userId = await ensureApiAgent(db, familyId);
  await loadScoped<typeof tasks.$inferSelect>(
    db,
    tasks,
    taskId,
    familyId,
    'Task not found',
  );
  return toggleTaskDone(db, userId, familyId, taskId);
}

// ─── Shopping ───────────────────────────────────────────────────────

export async function listPublicShopping(
  db: Database,
  familyId: string,
  currentDate: string = singaporeToday(),
): Promise<GroceryItem[]> {
  const userId = await ensureApiAgent(db, familyId);
  return listPendingGroceryItems(db, userId, familyId, currentDate);
}

export async function createPublicShoppingItem(
  db: Database,
  familyId: string,
  input: CreateGroceryItemInput,
): Promise<GroceryItem> {
  const userId = await ensureApiAgent(db, familyId);
  return addGroceryItem(db, userId, familyId, input);
}

export async function markPublicShoppingBought(
  db: Database,
  familyId: string,
  itemId: string,
): Promise<GroceryItem> {
  const userId = await ensureApiAgent(db, familyId);
  await loadScoped<typeof groceryItems.$inferSelect>(
    db,
    groceryItems,
    itemId,
    familyId,
    'Shopping item not found',
  );
  return markGroceryItemBought(db, userId, familyId, itemId);
}

// ─── Notes ──────────────────────────────────────────────────────────

/** Public notes are always `item` pages; rules admin is not exposed. */
export async function listPublicNotes(
  db: Database,
  familyId: string,
): Promise<Page[]> {
  const userId = await ensureApiAgent(db, familyId);
  return listByType(db, userId, 'item');
}

export async function createPublicNote(
  db: Database,
  familyId: string,
  input: { title: string; content: string },
): Promise<Page> {
  const userId = await ensureApiAgent(db, familyId);
  const result = await save(db, userId, {
    title: input.title.trim(),
    type: 'item',
    content: input.content,
  });
  return result.page;
}

// ─── Search ─────────────────────────────────────────────────────────

export async function searchPublicFamily(
  db: Database,
  familyId: string,
  query: string,
): Promise<SearchResponse> {
  const userId = await ensureApiAgent(db, familyId);
  return searchFamily(db, userId, query);
}
