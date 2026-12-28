import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, isNull, ne, or } from 'drizzle-orm';
import type {
  ListPagesQuery,
  Page,
  PageTitle,
  SavePageInput,
  WikiTarget,
} from '@bluetape/core/contracts/pages';
import {
  buildWikiTargetIndex,
  canonicalizeWikiReferences,
  parseWikiReferences,
  resolveWikiTarget,
  wikiTargetKey,
  type WikiTargetRecord,
} from '@bluetape/core/contracts/pages';
import type { FamilyRoleWithOwner } from '../auth/context.js';
import type { Database } from '../db/client.js';
import { links, pages, recipes } from '../db/schema.js';
import { AppError } from '../lib/errors.js';
import {
  assertFamily,
  requireAdmin,
  requireMember,
  requireProfile,
} from './permissions.js';

type PageRow = typeof pages.$inferSelect;

export interface ActiveFamily {
  familyId: string;
  userId: string;
  role: FamilyRoleWithOwner;
  locale: string;
}

/**
 * Pages routes carry no family ID: every read/write is scoped to the caller's
 * active family, resolved server-side from their profile. Clients can never
 * choose the family in a body or query.
 */
async function requireActiveFamily(
  db: Database,
  userId: string,
): Promise<ActiveFamily> {
  const profile = await requireProfile(db, userId);
  const familyId = profile.currentFamilyId;
  if (!familyId) {
    throw new AppError(404, 'not_found', 'No active family');
  }
  const member = await requireMember(db, familyId, userId);
  return {
    familyId,
    userId,
    role: member.role,
    locale: profile.locale,
  };
}

/** Lowercase words of any script joined by single hyphens. */
export function slugifyTitle(title: string): string {
  return title
    .normalize('NFC')
    .toLowerCase()
    .trim()
    // Marks too: Burmese vowels are marks, not letters.
    .replace(/[^\p{L}\p{M}\p{N}_\s-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function toPageDto(row: PageRow): Page {
  return {
    id: row.id,
    familyId: row.familyId,
    title: row.title,
    titleLocale: row.titleLocale,
    slug: row.slug,
    type: row.type as Page['type'],
    content: row.content,
    contentLocale: row.contentLocale,
    location: row.location,
    locationLocale: row.locationLocale,
    photoId: row.photoId,
    thumbnailPhotoId: row.thumbnailPhotoId,
    pinnedToToday: row.pinnedToToday,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    updatedAt: row.updatedAt,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === '23505'
  );
}

async function loadPage(
  db: Database,
  pageId: string,
): Promise<PageRow | null> {
  const [page] = await db
    .select()
    .from(pages)
    .where(eq(pages.id, pageId))
    .limit(1);
  return page ?? null;
}

async function requireOwnedPage(
  db: Database,
  pageId: string,
  familyId: string,
): Promise<PageRow> {
  const page = await loadPage(db, pageId);
  if (!page) {
    throw new AppError(404, 'not_found', 'Page not found');
  }
  assertFamily(page.familyId, familyId);
  return page;
}

// ─── Reads ──────────────────────────────────────────────────────────

/** Lists the active family's pages, newest first, optionally filtered. */
export async function listAll(
  db: Database,
  userId: string,
  query: ListPagesQuery = {},
): Promise<Page[]> {
  const { familyId } = await requireActiveFamily(db, userId);
  const filters = [eq(pages.familyId, familyId)];

  if (query.type) {
    filters.push(eq(pages.type, query.type));
  }
  if (query.pinned !== undefined) {
    const pinned = query.pinned
      ? eq(pages.pinnedToToday, true)
      : // Unpinned means "not pinned", which includes migrated NULL rows.
        or(eq(pages.pinnedToToday, false), isNull(pages.pinnedToToday))!;
    filters.push(pinned);
  }

  const rows = await db
    .select()
    .from(pages)
    .where(and(...filters))
    .orderBy(desc(pages.updatedAt));
  return rows.map(toPageDto);
}

/** Lists one page type in the active family, newest first. */
export async function listByType(
  db: Database,
  userId: string,
  type: Page['type'],
): Promise<Page[]> {
  return listAll(db, userId, { type });
}

/** By-ID read; a page from another family is 404, never a leak. */
export async function getById(
  db: Database,
  userId: string,
  pageId: string,
): Promise<Page> {
  const { familyId } = await requireActiveFamily(db, userId);
  return toPageDto(await requireOwnedPage(db, pageId, familyId));
}

/** Slug lookup is scoped to the active family's unique slug index. */
export async function getBySlug(
  db: Database,
  userId: string,
  slug: string,
): Promise<Page> {
  const { familyId } = await requireActiveFamily(db, userId);
  const [page] = await db
    .select()
    .from(pages)
    .where(and(eq(pages.familyId, familyId), eq(pages.slug, slug)))
    .limit(1);
  if (!page) {
    throw new AppError(404, 'not_found', 'Page not found');
  }
  return toPageDto(page);
}

/** All page titles, for link autocomplete. */
export async function allTitles(
  db: Database,
  userId: string,
): Promise<PageTitle[]> {
  const { familyId } = await requireActiveFamily(db, userId);
  const rows = await db
    .select({
      id: pages.id,
      title: pages.title,
      slug: pages.slug,
      type: pages.type,
    })
    .from(pages)
    .where(eq(pages.familyId, familyId))
    .orderBy(asc(pages.title));

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    slug: row.slug,
    type: row.type as Page['type'],
  }));
}

/**
 * Title → stable target map for wiki links: notes, rules and saved recipes.
 * Keys are lowercased titles plus `page:<id>` or `recipe:<id>`; clients rebuild the map from entries so Unicode
 * titles survive JSON.
 */
export async function wikiTargetMap(
  db: Database,
  userId: string,
): Promise<WikiTarget[]> {
  const { familyId } = await requireActiveFamily(db, userId);
  const [pageRows, recipeRows] = await Promise.all([
    db
      .select({
        id: pages.id,
        title: pages.title,
        slug: pages.slug,
        type: pages.type,
        photoId: pages.photoId,
        thumbnailPhotoId: pages.thumbnailPhotoId,
      })
      .from(pages)
      .where(eq(pages.familyId, familyId))
      .orderBy(asc(pages.title)),
    db
      .select({
        id: recipes.id,
        title: recipes.title,
        fileId: recipes.sourceImageStorageId,
        url: recipes.sourceImageUrl,
      })
      .from(recipes)
      .where(and(eq(recipes.familyId, familyId), eq(recipes.status, 'published')))
      .orderBy(asc(recipes.title)),
  ]);

  const targets = new Map<string, WikiTarget>();
  // Recipes first, so a note or rule keeps a title it shares with one.
  for (const row of [
    ...recipeRows.map(({ fileId, url, ...recipe }) => ({
      ...recipe,
      slug: null,
      type: 'recipe',
      photo: fileId || url ? { fileId, url } : null,
    })),
    ...pageRows.map(({ photoId, thumbnailPhotoId, ...page }) => {
      const fileId = thumbnailPhotoId ?? photoId;
      return { ...page, photo: fileId ? { fileId, url: null } : null };
    }),
  ]) {
    const target = { ...row, type: row.type as WikiTarget['type'] };
    for (const key of [row.title.toLowerCase(), wikiTargetKey(target)]) {
      targets.set(key, { key, ...target });
    }
  }
  return [...targets.values()];
}

// ─── Writes ─────────────────────────────────────────────────────────

/**
 * Saves a page (create when `pageId` is absent).
 *
 * Permissions (PLAN.md §12.12):
 * - notes (`item`): any member creates; only admin/owner edits or deletes.
 * - rules: admin/owner full CRUD.
 *
 * Every save rebuilds that page's outbound `links` rows from its content and
 * canonicalizes resolved references to `[[page:<id>|Label]]`.
 */
export async function save(
  db: Database,
  userId: string,
  input: SavePageInput,
): Promise<{ page: Page; created: boolean }> {
  const { familyId, role, locale } = await requireActiveFamily(db, userId);
  const isAdmin = role === 'owner' || role === 'admin';

  if (input.type === 'rule' && !isAdmin) {
    throw new AppError(403, 'forbidden', 'Only admins can create or edit rules');
  }

  const existing = input.pageId
    ? await requireOwnedPage(db, input.pageId, familyId)
    : null;

  // Creating is open to members for notes; editing any existing page is not.
  if (existing && !isAdmin) {
    throw new AppError(403, 'forbidden', 'Only admins can edit existing pages');
  }

  const slug = slugifyTitle(input.title);
  if (!slug) {
    throw new AppError(
      400,
      'bad_request',
      'Title must contain at least one alphanumeric character',
    );
  }

  const [slugConflict] = await db
    .select({ type: pages.type })
    .from(pages)
    .where(
      and(
        eq(pages.familyId, familyId),
        eq(pages.slug, slug),
        existing ? ne(pages.id, existing.id) : undefined,
      ),
    )
    .limit(1);
  if (slugConflict) {
    // Notes and rules share their names, so say which one has it.
    throw new AppError(409, 'conflict', `A page titled "${input.title}" already exists`, {
      type: slugConflict.type,
    });
  }

  const pageId = existing?.id ?? randomUUID();
  const now = Date.now();
  const location =
    input.location !== undefined
      ? input.location?.trim() || null
      : (existing?.location ?? null);
  const photoId =
    input.photoId !== undefined ? input.photoId : (existing?.photoId ?? null);
  const thumbnailPhotoId =
    input.thumbnailPhotoId !== undefined
      ? input.thumbnailPhotoId
      : (existing?.thumbnailPhotoId ?? null);
  const pinnedToToday =
    input.type === 'rule'
      ? (input.pinnedToToday ?? existing?.pinnedToToday ?? null)
      : null;

  // Text that did not change keeps the language it was written in.
  const localeOf = (field: 'title' | 'content' | 'location', text: string | null) =>
    existing && existing[field] === text ? existing[`${field}Locale`] : locale;

  try {
    await db.transaction(async (tx) => {
      const values = {
        title: input.title,
        titleLocale: localeOf('title', input.title),
        slug,
        type: input.type,
        content: input.content,
        contentLocale: localeOf('content', input.content),
        location,
        locationLocale: location === null ? null : localeOf('location', location),
        photoId,
        thumbnailPhotoId,
        pinnedToToday,
        updatedBy: userId,
        updatedAt: now,
      };

      if (existing) {
        await tx.update(pages).set(values).where(eq(pages.id, pageId));
      } else {
        await tx.insert(pages).values({
          id: pageId,
          familyId,
          createdBy: userId,
          ...values,
        });
      }

      // Resolve against the family's pages, including the new/edited record.
      const rows = await tx
        .select({
          id: pages.id,
          title: pages.title,
          slug: pages.slug,
          type: pages.type,
        })
        .from(pages)
        .where(eq(pages.familyId, familyId));
      const index = buildWikiTargetIndex(
        rows.map(
          (row): WikiTargetRecord => ({
            id: row.id,
            title: row.title,
            slug: row.slug,
            type: row.type,
          }),
        ),
      );

      const content = canonicalizeWikiReferences(input.content, index);

      await tx.delete(links).where(eq(links.sourcePageId, pageId));
      for (const reference of parseWikiReferences(input.content)) {
        const target = resolveWikiTarget(reference.target, index);
        if (target?.id === pageId) continue; // self-links are not persisted
        await tx.insert(links).values({
          id: randomUUID(),
          familyId,
          sourcePageId: pageId,
          targetTitle: target?.title ?? reference.label ?? reference.target,
          targetPageId: target?.id ?? null,
        });
      }

      if (content !== input.content) {
        await tx
          .update(pages)
          .set({ content })
          .where(eq(pages.id, pageId));
      }
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (isUniqueViolation(error)) {
      throw new AppError(
        409,
        'conflict',
        `A page titled "${input.title}" already exists`,
      );
    }
    throw error;
  }

  const saved = await loadPage(db, pageId);
  if (!saved) {
    throw new AppError(500, 'internal_error', 'Page could not be saved');
  }
  return { page: toPageDto(saved), created: existing === null };
}

/** Deletes a note or rule. Admins and the owner only. */
export async function remove(
  db: Database,
  userId: string,
  pageId: string,
): Promise<void> {
  const { familyId } = await requireActiveFamily(db, userId);
  await requireOwnedPage(db, pageId, familyId);
  await requireAdmin(db, familyId, userId);

  await db.transaction(async (tx) => {
    await tx.delete(links).where(eq(links.sourcePageId, pageId));
    await tx.delete(pages).where(eq(pages.id, pageId));
  });
}
