import type { Reminder } from '@bluetape/core/contracts/today';
import type { tasks } from '../db/schema.js';

type TaskRow = typeof tasks.$inferSelect;
type When = Pick<TaskRow, 'assigneeId' | 'timeOfDay'> & { dueDate?: string | null };

/**
 * The reminder to save with work, and who it is from. It needs a time and a
 * person. Changing when or for whom it goes off makes it yours; changing the
 * title does not.
 */
export function reminderColumns(
  userId: string,
  reminder: Reminder | null,
  when: When,
  before?: Pick<TaskRow, 'reminder' | 'reminderBy'> & When,
): Pick<TaskRow, 'reminder' | 'reminderBy'> {
  if (!reminder || !when.timeOfDay || !when.assigneeId) {
    return { reminder: null, reminderBy: null };
  }
  const same =
    before?.reminder === reminder &&
    before.timeOfDay === when.timeOfDay &&
    before.assigneeId === when.assigneeId &&
    before.dueDate === when.dueDate;
  return { reminder, reminderBy: same ? before.reminderBy : userId };
}
