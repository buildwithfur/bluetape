import { randomUUID } from 'node:crypto';
import { and, eq, inArray, max } from 'drizzle-orm';
import type { BringInput } from '@bluetape/core/contracts/bring';
import {
  buildWikiTargetIndex,
  parseWikiReferences,
  resolveWikiTarget,
} from '@bluetape/core/contracts/pages';
import { slugifyTitle } from '@bluetape/core/wiki';
import type { Database } from '../db/client.js';
import {
  families,
  files,
  groceryItems,
  itemPhotos,
  links,
  pages,
  routineCompletions,
  routines,
  tasks,
} from '../db/schema.js';
import { AppError } from '../lib/errors.js';
import { dayColumns } from './routines.js';
import { requireActiveFamily } from './today.js';

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

const MAX_TITLE = 200;
/** Postgres takes at most 65,535 values in one statement. */
const ROWS_AT_ONCE = 1_000;

function* inGroups<T>(rows: T[]): Generator<T[]> {
  for (let start = 0; start < rows.length; start += ROWS_AT_ONCE) {
    yield rows.slice(start, start + ROWS_AT_ONCE);
  }
}

/** A title no other page of the family has: "Wi-Fi", then "Wi-Fi 2". */
function freeTitle(title: string, taken: Set<string>): { title: string; slug: string } {
  for (let number = 1; ; number += 1) {
    const end = number === 1 ? '' : ` ${number}`;
    const next = title.slice(0, MAX_TITLE - end.length) + end;
    const slug = slugifyTitle(next);
    if (!slug) throw new AppError(400, 'bad_request', 'Title must contain a letter or number');
    if (!taken.has(slug)) return { title: next, slug };
  }
}

/** Every photo has to be one that was uploaded to this family. */
async function requirePhotos(tx: Transaction, familyId: string, input: BringInput): Promise<void> {
  const wanted = [
    ...new Set(
      [...input.pages, ...input.itemPhotos]
        .flatMap(({ photoId, thumbnailPhotoId }) => [photoId, thumbnailPhotoId])
        .filter((id) => id !== null),
    ),
  ];
  let found = 0;
  for (const ids of inGroups(wanted)) {
    found += (
      await tx
        .select({ id: files.id })
        .from(files)
        .where(and(eq(files.familyId, familyId), inArray(files.id, ids)))
    ).length;
  }
  if (found !== wanted.length) throw new AppError(404, 'not_found', 'File not found');
}

async function bringPages(
  tx: Transaction,
  familyId: string,
  userId: string,
  brought: BringInput['pages'],
): Promise<void> {
  if (brought.length === 0) return;
  const existing = await tx
    .select({ id: pages.id, title: pages.title, slug: pages.slug, type: pages.type })
    .from(pages)
    .where(eq(pages.familyId, familyId));
  const known = new Set(existing.map(({ id }) => id));
  const taken = new Set(existing.map(({ slug }) => slug));

  const rows = brought
    .filter(({ id }) => !known.has(id))
    .map((page) => {
      const named = freeTitle(page.title, taken);
      taken.add(named.slug);
      return {
        ...page,
        ...named,
        familyId,
        pinnedToToday: page.type === 'rule' ? page.pinnedToToday : null,
        createdBy: userId,
        updatedBy: userId,
      };
    });
  const added = new Set<string>();
  for (const group of inGroups(rows)) {
    const saved = await tx
      .insert(pages)
      .values(group)
      .onConflictDoNothing({ target: pages.id })
      .returning({ id: pages.id });
    saved.forEach(({ id }) => added.add(id));
  }

  const now = rows.filter(({ id }) => added.has(id));
  const index = buildWikiTargetIndex([...existing, ...now]);
  const references = now.flatMap(({ id: sourcePageId, content }) =>
    parseWikiReferences(content).flatMap((reference) => {
      const target = resolveWikiTarget(reference.target, index);
      if (target?.id === sourcePageId) return [];
      return {
        id: randomUUID(),
        familyId,
        sourcePageId,
        targetTitle: target?.title ?? reference.label ?? reference.target,
        targetPageId: target?.id ?? null,
      };
    }),
  );
  for (const group of inGroups(references)) await tx.insert(links).values(group);
}

async function bringRoutines(
  tx: Transaction,
  familyId: string,
  userId: string,
  brought: BringInput['routines'],
): Promise<void> {
  if (brought.length === 0) return;
  const [last] = await tx
    .select({ order: max(routines.sortOrder) })
    .from(routines)
    .where(eq(routines.familyId, familyId));
  const first = (last?.order ?? -1) + 1;

  const added = new Set<string>();
  for (const group of inGroups(brought)) {
    const saved = await tx
      .insert(routines)
      .values(
        group.map(({ doneOn: _doneOn, daysOfWeek, dayOfMonth, ...routine }) => ({
          ...routine,
          ...dayColumns(routine.frequency, daysOfWeek, dayOfMonth),
          sortOrder: first + routine.sortOrder,
          familyId,
          createdBy: userId,
          assigneeId: userId,
        })),
      )
      .onConflictDoNothing({ target: routines.id })
      .returning({ id: routines.id });
    saved.forEach(({ id }) => added.add(id));
  }

  // Only for repeats added just now: an ID that was already there can be another family's.
  const ticks = brought
    .filter(({ id }) => added.has(id))
    .flatMap(({ id, doneOn }) =>
      [...new Set(doneOn)].map((date) => ({
        id: randomUUID(),
        familyId,
        routineId: id,
        date,
        completedBy: userId,
      })),
    );
  for (const group of inGroups(ticks)) await tx.insert(routineCompletions).values(group);
}

/**
 * Adds everything to the caller's current family, as theirs, or adds nothing.
 * Rows sent before are left as they are, so a lost answer can be tried again.
 * Repeats and house rules are for admins and the owner, as everywhere else.
 */
export async function bring(db: Database, userId: string, input: BringInput): Promise<void> {
  const { familyId, member } = await requireActiveFamily(db, userId);
  if (
    member.role === 'user' &&
    (input.routines.length > 0 || input.pages.some(({ type }) => type === 'rule'))
  ) {
    throw new AppError(403, 'forbidden', 'Only admins can add repeating tasks and house rules');
  }

  await db.transaction(async (tx) => {
    // One at a time for each family, so that two can't take the same title.
    await tx
      .select({ id: families.id })
      .from(families)
      .where(eq(families.id, familyId))
      .for('update');
    await requirePhotos(tx, familyId, input);

    for (const group of inGroups(input.tasks)) {
      await tx
        .insert(tasks)
        .values(group.map((task) => ({ ...task, familyId, createdBy: userId, assigneeId: userId })))
        .onConflictDoNothing({ target: tasks.id });
    }
    await bringRoutines(tx, familyId, userId, input.routines);
    for (const group of inGroups(input.shopping)) {
      await tx
        .insert(groceryItems)
        .values(
          group.map((item) => ({
            ...item,
            familyId,
            addedBy: userId,
            boughtBy: item.status === 'bought' ? userId : null,
          })),
        )
        .onConflictDoNothing({ target: groceryItems.id });
    }
    const now = Date.now();
    for (const group of inGroups(input.itemPhotos)) {
      await tx
        .insert(itemPhotos)
        .values(group.map((photo) => ({ ...photo, familyId, updatedBy: userId, updatedAt: now })))
        .onConflictDoNothing();
    }
    await bringPages(tx, familyId, userId, input.pages);
  });
}
