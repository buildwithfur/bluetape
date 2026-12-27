import { Hono } from 'hono';
import type { Context } from 'hono';
import type { z } from 'zod';
import {
  routineCompletionQuerySchema,
  toggleRoutineCompletionSchema,
} from '@bluetape/core/contracts/routines';
import type { Database } from '../db/client.js';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import { AppError } from '../lib/errors.js';
import { parseJsonBody } from '../lib/validate.js';
import {
  isRoutineDone,
  toggleRoutineCompletion,
} from '../services/completions.js';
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

/**
 * Completion state lookup, mounted at `/routine-completions`:
 * `GET /routine-completions?routineId=&date=`.
 */
export function createCompletionRoutes(db: Database): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/', async (c) => {
    const userId = requireUserId(c);
    const query = parseQuery(c, routineCompletionQuerySchema);
    const { familyId } = await requireActiveFamily(db, userId);
    return c.json(
      await isRoutineDone(db, userId, familyId, query.routineId, query.date),
    );
  });

  return routes;
}

/**
 * Completion toggle, mounted at `/routines` so the route is
 * `POST /routines/:id/completions/toggle`.
 */
export function createRoutineCompletionRoutes(db: Database): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.post('/:id/completions/toggle', async (c) => {
    const userId = requireUserId(c);
    const input = await parseJsonBody(c, toggleRoutineCompletionSchema);
    const { familyId } = await requireActiveFamily(db, userId);
    return c.json(
      await toggleRoutineCompletion(
        db,
        userId,
        familyId,
        c.req.param('id'),
        input.date,
      ),
    );
  });

  return routes;
}
