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
import { reminderColumns } from './reminders.js';
import { toTaskDto } from './today.js';

type TaskRow = typeof tasks.$inferSelect;

/** A blank note is no note. */
function noteColumns(
  note: string | null | undefined,
  locale: string,
): Pick<TaskRow, 'note' | 'noteLocale'> {
  const text = note?.trim();
  return text ? { note: text, noteLocale: locale } : { note: null, noteLocale: null };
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

  return rows.map(toTaskDto);
}

export async function getTask(
  db: Database,
  userId: string,
  familyId: string,
  taskId: string,
): Promise<Task> {
  const row = await loadTask(db, familyId, taskId);
  await requireMember(db, familyId, userId);
  return toTaskDto(row);
}

export async function addTask(
  db: Database,
  userId: string,
  familyId: string,
  input: CreateTaskInput,
): Promise<Task> {
  const { role } = await requireMember(db, familyId, userId);
  const profile = await requireProfile(db, userId);

  const title = input.title.trim();
  if (!title) {
    throw new AppError(400, 'bad_request', 'Task title cannot be empty');
  }
  await requireAssignee(db, familyId, input.assigneeId);
  if (input.reminder === 'urgent' && role === 'user' && input.assigneeId !== userId) {
    throw new AppError(403, 'forbidden', 'Only a family admin can ring in quiet hours');
  }

  const when = {
    dueDate: input.dueDate ?? null,
    assigneeId: input.assigneeId ?? null,
    timeOfDay: input.timeOfDay ?? null,
  };
  const [created] = await db
    .insert(tasks)
    .values({
      id: randomUUID(),
      familyId,
      title,
      titleLocale: profile.locale,
      ...noteColumns(input.note, profile.locale),
      status: 'pending',
      ...when,
      ...reminderColumns(userId, input.reminder ?? null, when),
      createdBy: userId,
      completedAt: null,
      createdAt: Date.now(),
    })
    .returning();

  return toTaskDto(created);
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

  return toTaskDto(updated);
}

/** Only admins and owners may edit a task. */
export async function updateTaskDetails(
  db: Database,
  userId: string,
  familyId: string,
  taskId: string,
  input: UpdateTaskDetailsInput,
): Promise<Task> {
  const existing = await loadTask(db, familyId, taskId);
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
    Object.assign(patch, noteColumns(input.note, profile.locale));
  }
  if (input.dueDate !== undefined) {
    patch.dueDate = input.dueDate;
  }
  if (input.assigneeId !== undefined) {
    await requireAssignee(db, familyId, input.assigneeId);
    patch.assigneeId = input.assigneeId;
  }
  if (input.timeOfDay !== undefined) {
    patch.timeOfDay = input.timeOfDay;
  }
  Object.assign(
    patch,
    reminderColumns(
      userId,
      input.reminder === undefined ? (existing.reminder as Task['reminder']) : input.reminder,
      { ...existing, ...patch },
      existing,
    ),
  );

  const [updated] = await db
    .update(tasks)
    .set(patch)
    .where(eq(tasks.id, taskId))
    .returning();

  return toTaskDto(updated);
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
