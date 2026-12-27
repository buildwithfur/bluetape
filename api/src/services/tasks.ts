import { randomUUID } from 'node:crypto';
import { and, desc, eq, gt, isNull, or } from 'drizzle-orm';
import type {
  CreateTaskInput,
  Task,
  TaskListQuery,
  UpdateTaskDetailsInput,
} from '@bluetape/core/contracts/tasks';
import type { Database } from '../db/client.js';
import { tasks } from '../db/schema.js';
import { AppError } from '../lib/errors.js';
import {
  assertFamily,
  requireAdmin,
  requireAssignee,
  requireMember,
  requireProfile,
} from './permissions.js';

type TaskRow = typeof tasks.$inferSelect;

function toTask(row: TaskRow): Task {
  return {
    id: row.id,
    familyId: row.familyId,
    title: row.title,
    titleLocale: row.titleLocale,
    note: row.note,
    noteLocale: row.noteLocale,
    status: row.status as Task['status'],
    dueDate: row.dueDate,
    assigneeId: row.assigneeId,
    timeOfDay: row.timeOfDay,
    createdBy: row.createdBy,
    completedAt: row.completedAt,
    createdAt: row.createdAt,
  };
}

async function loadTask(
  db: Database,
  familyId: string,
  taskId: string,
): Promise<TaskRow> {
  const [row] = await db
    .select()
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);
  if (!row) {
    throw new AppError(404, 'not_found', 'Task not found');
  }
  assertFamily(row.familyId, familyId);
  return row;
}

/**
 * Family-scoped task list. `status` filters pending/done; `scope` + `date`
 * narrow by due date without ever trusting a family from the request.
 */
export async function listTasks(
  db: Database,
  userId: string,
  familyId: string,
  query: TaskListQuery,
): Promise<Task[]> {
  await requireMember(db, familyId, userId);

  const conditions = [eq(tasks.familyId, familyId)];
  if (query.status) {
    conditions.push(eq(tasks.status, query.status));
  }
  if (query.date && query.scope === 'today') {
    const today = or(eq(tasks.dueDate, query.date), isNull(tasks.dueDate));
    if (today) conditions.push(today);
  } else if (query.date && query.scope === 'upcoming') {
    conditions.push(gt(tasks.dueDate, query.date));
  }

  const rows = await db
    .select()
    .from(tasks)
    .where(and(...conditions))
    .orderBy(desc(tasks.createdAt));

  return rows.map(toTask);
}

export async function getTask(
  db: Database,
  userId: string,
  familyId: string,
  taskId: string,
): Promise<Task> {
  const row = await loadTask(db, familyId, taskId);
  await requireMember(db, familyId, userId);
  return toTask(row);
}

export async function addTask(
  db: Database,
  userId: string,
  familyId: string,
  input: CreateTaskInput,
): Promise<Task> {
  await requireMember(db, familyId, userId);
  const profile = await requireProfile(db, userId);

  const title = input.title.trim();
  if (!title) {
    throw new AppError(400, 'bad_request', 'Task title cannot be empty');
  }
  await requireAssignee(db, familyId, input.assigneeId);

  const [created] = await db
    .insert(tasks)
    .values({
      id: randomUUID(),
      familyId,
      title,
      titleLocale: profile.locale,
      status: 'pending',
      dueDate: input.dueDate ?? null,
      assigneeId: input.assigneeId ?? null,
      timeOfDay: input.timeOfDay ?? null,
      createdBy: userId,
      completedAt: null,
      createdAt: Date.now(),
    })
    .returning();

  return toTask(created);
}

/** Any member may toggle completion; toggling back clears `completedAt`. */
export async function toggleTaskDone(
  db: Database,
  userId: string,
  familyId: string,
  taskId: string,
): Promise<Task> {
  const existing = await loadTask(db, familyId, taskId);
  await requireMember(db, familyId, userId);

  const isDone = existing.status === 'done';
  const [updated] = await db
    .update(tasks)
    .set({
      status: isDone ? 'pending' : 'done',
      completedAt: isDone ? null : Date.now(),
    })
    .where(eq(tasks.id, taskId))
    .returning();

  return toTask(updated);
}

/** Title, note, person and time are admin-owner editable; due date stays fixed after creation. */
export async function updateTaskDetails(
  db: Database,
  userId: string,
  familyId: string,
  taskId: string,
  input: UpdateTaskDetailsInput,
): Promise<Task> {
  await loadTask(db, familyId, taskId);
  await requireAdmin(db, familyId, userId);
  const profile = await requireProfile(db, userId);

  const patch: Partial<typeof tasks.$inferInsert> = {};
  if (input.title !== undefined) {
    const title = input.title.trim();
    if (!title) {
      throw new AppError(400, 'bad_request', 'Task title cannot be empty');
    }
    patch.title = title;
    patch.titleLocale = profile.locale;
  }
  if (input.note !== undefined) {
    const note = input.note?.trim() ?? '';
    patch.note = note === '' ? null : note;
    patch.noteLocale = note === '' ? null : profile.locale;
  }

  if (input.assigneeId !== undefined) {
    await requireAssignee(db, familyId, input.assigneeId);
    patch.assigneeId = input.assigneeId;
  }
  if (input.timeOfDay !== undefined) {
    patch.timeOfDay = input.timeOfDay;
  }

  const [updated] = await db
    .update(tasks)
    .set(patch)
    .where(eq(tasks.id, taskId))
    .returning();

  return toTask(updated);
}

/** Hard delete: the creator or a family admin/owner. */
export async function removeTask(
  db: Database,
  userId: string,
  familyId: string,
  taskId: string,
): Promise<void> {
  const existing = await loadTask(db, familyId, taskId);
  const member = await requireMember(db, familyId, userId);

  const canDelete =
    existing.createdBy === userId ||
    member.role === 'owner' ||
    member.role === 'admin';
  if (!canDelete) {
    throw new AppError(
      403,
      'forbidden',
      'Only the task creator or a family admin can delete this task',
    );
  }

  await db.delete(tasks).where(eq(tasks.id, taskId));
}
