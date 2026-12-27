import { Hono } from 'hono';
import type { Context } from 'hono';
import { z } from 'zod';
import { createGroceryItemSchema } from '@bluetape/core/contracts/grocery';
import { pageTitleInputSchema } from '@bluetape/core/contracts/pages';
import { createTaskSchema, taskStatusSchema } from '@bluetape/core/contracts/tasks';
import {
  calendarDateSchema,
  searchQuerySchema,
} from '@bluetape/core/contracts/today';
import type { AppEnv } from '../auth/middleware.js';
import type { Database } from '../db/client.js';
import { AppError } from '../lib/errors.js';
import { parseJsonBody } from '../lib/validate.js';
import {
  apiKeyMiddleware,
  requireApiKey,
  type ApiKeyEnv,
} from '../middleware/apiKey.js';
import {
  createPublicNote,
  createPublicShoppingItem,
  createPublicTask,
  getPublicToday,
  listPublicNotes,
  listPublicShopping,
  listPublicTasks,
  markPublicShoppingBought,
  searchPublicFamily,
  togglePublicTask,
} from '../services/publicApi.js';

/** `POST /notes` body: notes are created as `item` pages, never rules. */
const createPublicNoteSchema = z.object({
  title: pageTitleInputSchema,
  content: z.string().max(100_000).default(''),
});

const publicTodayQuerySchema = z.object({
  date: calendarDateSchema.optional(),
});

const publicTaskListQuerySchema = z.object({
  status: taskStatusSchema.optional(),
});

const publicNoteListQuerySchema = z.object({
  type: z.literal('item').optional(),
});

/** `parseJsonBody` is typed for `AppEnv`; it never reads variables. */
function parseBody<TSchema extends z.ZodType>(
  c: Context<ApiKeyEnv>,
  schema: TSchema,
): Promise<z.infer<TSchema>> {
  return parseJsonBody(c as unknown as Context<AppEnv>, schema);
}

function parseQuery<TSchema extends z.ZodType>(
  c: Context<ApiKeyEnv>,
  schema: TSchema,
): z.infer<TSchema> {
  const result = schema.safeParse(c.req.query());
  if (!result.success) {
    throw new AppError(
      400,
      'bad_request',
      'Invalid query parameters',
      result.error.issues,
    );
  }
  return result.data;
}

/**
 * Public agent API, mounted at `/api/v1/public`.
 *
 * Authentication is Bearer API key only. `familyId` always comes from the
 * key binding (`requireApiKey`) — never from a body or query parameter. The
 * surface is intentionally small: reads plus task/shopping/note creation and
 * task/shopping completion. There are no delete or rules-admin routes.
 */
export function createPublicApiRoutes(db: Database): Hono<ApiKeyEnv> {
  const routes = new Hono<ApiKeyEnv>();

  routes.use('*', apiKeyMiddleware(db));

  // ── Today ────────────────────────────────────────────────────────
  routes.get('/today', async (c) => {
    const { familyId } = requireApiKey(c);
    const { date } = parseQuery(c, publicTodayQuerySchema);
    return c.json(await getPublicToday(db, familyId, date));
  });

  // ── Tasks ────────────────────────────────────────────────────────
  routes.get('/tasks', async (c) => {
    const { familyId } = requireApiKey(c);
    const { status } = parseQuery(c, publicTaskListQuerySchema);
    return c.json(await listPublicTasks(db, familyId, status));
  });

  routes.post('/tasks', async (c) => {
    const { familyId } = requireApiKey(c);
    const input = await parseBody(c, createTaskSchema);
    return c.json(await createPublicTask(db, familyId, input), 201);
  });

  routes.post('/tasks/:id/toggle', async (c) => {
    const { familyId } = requireApiKey(c);
    return c.json(await togglePublicTask(db, familyId, c.req.param('id')));
  });

  // ── Shopping ─────────────────────────────────────────────────────
  routes.get('/shopping', async (c) => {
    const { familyId } = requireApiKey(c);
    return c.json(await listPublicShopping(db, familyId));
  });

  routes.post('/shopping', async (c) => {
    const { familyId } = requireApiKey(c);
    const input = await parseBody(c, createGroceryItemSchema);
    return c.json(await createPublicShoppingItem(db, familyId, input), 201);
  });

  routes.post('/shopping/:id/bought', async (c) => {
    const { familyId } = requireApiKey(c);
    return c.json(
      await markPublicShoppingBought(db, familyId, c.req.param('id')),
    );
  });

  // ── Notes ────────────────────────────────────────────────────────
  routes.get('/notes', async (c) => {
    const { familyId } = requireApiKey(c);
    parseQuery(c, publicNoteListQuerySchema);
    return c.json(await listPublicNotes(db, familyId));
  });

  routes.post('/notes', async (c) => {
    const { familyId } = requireApiKey(c);
    const input = await parseBody(c, createPublicNoteSchema);
    return c.json(await createPublicNote(db, familyId, input), 201);
  });

  // ── Search ───────────────────────────────────────────────────────
  routes.get('/search', async (c) => {
    const { familyId } = requireApiKey(c);
    const { q } = parseQuery(c, searchQuerySchema);
    return c.json(await searchPublicFamily(db, familyId, q));
  });

  return routes;
}
