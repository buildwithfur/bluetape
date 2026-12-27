import { Hono } from 'hono';
import type { Context } from 'hono';
import type { z } from 'zod';
import {
  createRoutineSchema,
  routineListQuerySchema,
  updateRoutineSchema,
} from '@bluetape/core/contracts/routines';
import type { Database } from '../db/client.js';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import { AppError } from '../lib/errors.js';
import { parseJsonBody } from '../lib/validate.js';
import {
  createRoutine,
  getRoutine,
  listAllRoutines,
  listRoutines,
  removeRoutine,
  updateRoutine,
} from '../services/routines.js';
import { requireActiveFamily } from '../services/today.js';

function parseQuery<TSchema extends z.ZodType>(
  c: Context<AppEnv>,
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

/** Routine CRUD, mounted at `/routines` (and under `/api/v1` in production). */
export function createRoutineRoutes(db: Database): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/', async (c) => {
    const userId = requireUserId(c);
    const query = parseQuery(c, routineListQuerySchema);
    const { familyId } = await requireActiveFamily(db, userId);
    const routines =
      query.active === false
        ? await listAllRoutines(db, userId, familyId)
        : await listRoutines(db, userId, familyId);
    return c.json(routines);
  });

  routes.get('/:id', async (c) => {
    const userId = requireUserId(c);
    const { familyId } = await requireActiveFamily(db, userId);
    return c.json(await getRoutine(db, userId, familyId, c.req.param('id')));
  });

  routes.post('/', async (c) => {
    const userId = requireUserId(c);
    const input = await parseJsonBody(c, createRoutineSchema);
    const { familyId } = await requireActiveFamily(db, userId);
    return c.json(await createRoutine(db, userId, familyId, input), 201);
  });

  routes.patch('/:id', async (c) => {
    const userId = requireUserId(c);
    const input = await parseJsonBody(c, updateRoutineSchema);
    const { familyId } = await requireActiveFamily(db, userId);
    return c.json(
      await updateRoutine(db, userId, familyId, c.req.param('id'), input),
    );
  });

  routes.delete('/:id', async (c) => {
    const userId = requireUserId(c);
    const { familyId } = await requireActiveFamily(db, userId);
    await removeRoutine(db, userId, familyId, c.req.param('id'));
    return c.body(null, 204);
  });

  return routes;
}
