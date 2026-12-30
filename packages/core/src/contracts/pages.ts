import { z } from 'zod';
import { idSchema } from './common.js';
import { pageTypeSchema } from './today.js';

/**
 * Page (household note / rule) DTOs and request bodies.
 *
 * `pageSchema` lives in `today.ts` because `/sync` already returns pinned
 * rules; it is re-exported here so page-only clients have one import.
 */
export { pageSchema, pageTypeSchema } from './today.js';
export type { Page, PageType } from './today.js';

// ─── Wiki target types ──────────────────────────────────────────────

/**
 * A title a `[[wiki link]]` may resolve to. Recipes are included so the
 * target map shape does not change when recipe links are added.
 */
export const wikiTargetTypeSchema = z.enum(['item', 'rule', 'recipe']);
export type WikiTargetType = z.infer<typeof wikiTargetTypeSchema>;

/** Minimal page identity used by link autocomplete and title lookups. */
export const pageTitleSchema = z.object({
  id: idSchema,
  title: z.string(),
  slug: z.string(),
  type: pageTypeSchema,
});

export type PageTitle = z.infer<typeof pageTitleSchema>;

/**
 * One entry in the rendered-wiki target map. `key` is `page:<id>` or the
 * lowercased title; the client rebuilds an in-memory map from these entries
 * because JSON object keys are not guaranteed to preserve Unicode titles.
 */
export const wikiTargetSchema = z.object({
  key: idSchema,
  id: idSchema,
  title: z.string(),
  slug: z.string().nullable(),
  type: wikiTargetTypeSchema,
  /** A small picture: a photo of the family's, or one linked from a recipe's source. */
  photo: z
    .object({ fileId: idSchema.nullable(), url: z.string().nullable() })
    .nullable()
    // Absent from a server that is older than the app.
    .optional(),
});

export type WikiTarget = z.infer<typeof wikiTargetSchema>;

// ─── Request bodies ─────────────────────────────────────────────────

export const pageTitleInputSchema = z.string().trim().min(1).max(200);

export const savePageSchema = z.object({
  /** Present to update; omitted to create. */
  pageId: idSchema.optional(),
  title: pageTitleInputSchema,
  type: pageTypeSchema,
  content: z.string().max(100_000).default(''),
  location: z.string().trim().max(500).nullable().optional(),
  /** Plain file IDs for now; file ownership/validation lands with storage. */
  photoId: idSchema.nullable().optional(),
  thumbnailPhotoId: idSchema.nullable().optional(),
  /** Only meaningful for rules; item pages always store null. */
  pinnedToToday: z.boolean().optional(),
});

export type SavePageInput = z.infer<typeof savePageSchema>;

export const removePageSchema = z.object({
  pageId: idSchema,
});

export type RemovePageInput = z.infer<typeof removePageSchema>;

const booleanQuerySchema = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1');

export const listPagesQuerySchema = z.object({
  type: pageTypeSchema.optional(),
  pinned: booleanQuerySchema.optional(),
});

export type ListPagesQuery = z.infer<typeof listPagesQuerySchema>;

// Re-exported through this module because the core package export map exposes
// `./contracts/*` (not `./wiki`); the API still shares one lexer with clients.
export * from '../wiki/wiki.js';
