import { Hono } from 'hono';
import {
  createTaskSchema,
  taskListQuerySchema,
  updateTaskDetailsSchema,
} from '@bluetape/core/contracts/tasks';
import type { Database } from '../db/client.js';
import { requireUserId, type AppEnv } from '../auth/middleware.js';
import { parseJsonBody, parseQuery } from '../lib/validate.js';
import {
  addTask,
  getTask,
  listTasks,
  removeTask,
  toggleTaskDone,
  updateTaskDetails,
} from '../services/tasks.js';
import { requireActiveFamily } from '../services/today.js';

/** One-off task routes, mounted at `/tasks`. */
export function createTaskRoutes(db: Database): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/', async (c) => {
    const userId = requireUserId(c);
    const query = parseQuery(c, taskListQuerySchema);
    const { familyId } = await requireActiveFamily(db, userId);
    return c.json(await listTasks(db, userId, familyId, query));
  });

  routes.get('/:id', async (c) => {
    const userId = requireUserId(c);
    const { familyId } = await requireActiveFamily(db, userId);
    return c.json(await getTask(db, userId, familyId, c.req.param('id')));
  });

  routes.post('/', async (c) => {
    const userId = requireUserId(c);
    const input = await parseJsonBody(c, createTaskSchema);
    const { familyId } = await requireActiveFamily(db, userId);
    return c.json(await addTask(db, userId, familyId, input), 201);
  });

  routes.patch('/:id', async (c) => {
    const userId = requireUserId(c);
    const input = await parseJsonBody(c, updateTaskDetailsSchema);
    const { familyId } = await requireActiveFamily(db, userId);
    return c.json(
      await updateTaskDetails(db, userId, familyId, c.req.param('id'), input),
    );
  });

  routes.post('/:id/toggle', async (c) => {
    const userId = requireUserId(c);
    const { familyId } = await requireActiveFamily(db, userId);
    return c.json(
      await toggleTaskDone(db, userId, familyId, c.req.param('id')),
    );
  });

  routes.delete('/:id', async (c) => {
    const userId = requireUserId(c);
    const { familyId } = await requireActiveFamily(db, userId);
    await removeTask(db, userId, familyId, c.req.param('id'));
    return c.body(null, 204);
  });

  return routes;
}
